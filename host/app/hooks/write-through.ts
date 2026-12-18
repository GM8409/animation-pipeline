// 一条编辑落盘的骨架（从 `useEditClip` 抽出来的，2026-12-15）：字幕坞来了第三个调用方。
//
// 顺序是这一层的全部意义，抄三遍迟早有一份写反：
//   1. 用**当前 store 里的 scene** 找 clip（不是坞传进来的旧快照）；
//   2. 写盘成功之后才更新 store——先改内存再写盘，写失败时屏幕上已经变了；
//   3. 用后端写回的文档替换内存（`commit...` 已经校验过），不是本地 patch 的结果。
//
// 2026-12-15 晚接两件事（连点两次「＋card」自己撞自己的乐观锁，右上角 `/op 409`）：
//   · **串行队列**：整段包进 `serialized(file, …)`（`host/write-queue.ts`）。`base` 不在入队前
//     冻住，而是排到队、真正发请求那一刻才从 `sceneStore.get().hashes[file]` 读——前一条写
//     没回来时，后一条若还带旧 hash，writer 当"别人改过"拒掉（409）。
//   · **409 重读重试一次**：乐观锁撞了，先 `loadScene` 重读整份（新 hash 写回 store），再试
//     一次；还 409 才算失败。文案不给裸状态码。
//
// 纯核心 `enqueueWrite` 与 `explainFailure` 抽到本文件顶层（不依赖 React），方便单测压；
// hook 只做 store 接线与"说一句话"。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { findClip } from '../../lookup.ts';
import { serialized } from '../../write-queue.ts';
import { loadScene, SceneError } from '../../store/dispatch.ts';
import type { Scene, WriterTarget } from '../../store/dispatch.ts';
import { useSay } from '../status.ts';
import { dismissError, publishError } from '../../error-bus.ts';

type Clip = Exclude<ReturnType<typeof findClip>['clip'], null>;

/** 写盘要做的事：拿到当前 clip / 文件 / target / base，返回"成功之后那句话"。 */
export type Task = (args: {
  readonly clip: Clip;
  readonly file: string;
  readonly target: WriterTarget;
  readonly base: string | undefined;
}) => Promise<string>;

export interface WriteOptions {
  /** 直接拖拽类落盘：成功不弹底部 toast（画面已经跟着手动了，再冒一条回执是噪音）。 */
  readonly quiet?: boolean;
  /** 写盘结束通知（成功/失败）；拖块用它决定保留预览还是回弹。 */
  readonly onDone?: (ok: boolean) => void;
}

export interface WriteThrough {
  /** 失败不抛：错误文案进 `status`（坞只显示）。 */
  readonly run: (clipId: string, task: Task, options?: WriteOptions) => Promise<void>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

/**
 * 纯核心的环境接缝：不碰 React / store，单测里注入假实现即可压队列与重试。
 * `getState` 每次调用都要读**当下**快照（队列里后一条写要看前一条写完的结果）。
 */
export interface WriteCoreEnv {
  readonly getState: () => {
    readonly scene: unknown;
    readonly root: string | null;
    readonly hashes: Readonly<Record<string, string>>;
  };
  readonly findClip: (scene: unknown, clipId: string) => { clip: Clip; file: string };
  readonly loadScene: (target: WriterTarget) => Promise<{ scene: unknown; hashes: Readonly<Record<string, string>> }>;
  /** 409 重读之后：把磁盘那份 scene / hashes 换回内存。 */
  readonly applyReload: (scene: unknown, hashes: Readonly<Record<string, string>>) => void;
}

/** 乐观锁撞了（409）：别处改过这份文件，base 对不上。 */
export const isConflict = (error: unknown): boolean =>
  error instanceof SceneError && (error.status === 409 || error.message.endsWith(' 409'));

/** 给人看的失败原因：裸 `/op 409` 这种路由+状态码不上屏，409 单独说人话。 */
export function explainFailure(error: unknown): string {
  if (isConflict(error)) return '这一份刚被别处改过，重读后仍写不进去';
  const detail =
    error instanceof SceneError && error.issues.length > 0
      ? error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')
      : error instanceof Error
        ? error.message
        : String(error);
  return `没写进去：${detail}`;
}

/**
 * 一次尝试：从**当下**的 store 重找 clip、读当下的 hash 当 base。
 * 409 就重读整份 scene（新 hash 写回）再试一次；第二次还撞才算失败。
 */
async function attemptWrite(
  env: WriteCoreEnv,
  target: WriterTarget,
  clipId: string,
  task: Task,
  retried: boolean,
): Promise<string> {
  const fresh = env.getState();
  if (fresh.scene === null || fresh.root === null) return '工程已经关了：这一步没写成';
  const { clip, file } = env.findClip(fresh.scene, clipId);
  const base = fresh.hashes[file];
  try {
    return await task({ clip, file, target, base });
  } catch (error) {
    if (!isConflict(error) || retried) throw error;
    // 别人（或上一条没回来的自己）改了这份：重读整份拿新 hash，内存换成磁盘的样子再写。
    const loaded = await env.loadScene(target);
    env.applyReload(loaded.scene, loaded.hashes);
    return attemptWrite(env, target, clipId, task, true);
  }
}

/**
 * 入队一条写盘：同一文件排队、不同文件互不阻塞。`base` 绝不在入队前读，
 * 由 `attemptWrite` 在轮到时现取。
 */
export function enqueueWrite(
  target: WriterTarget,
  clipId: string,
  task: Task,
  env: WriteCoreEnv,
): Promise<string> {
  // 队列键只要文件名：入队前从当前快照取一次就够；base 绝不在这里读。
  const { file } = env.findClip(env.getState().scene, clipId);
  return serialized(file, () => attemptWrite(env, target, clipId, task, false));
}

export function useWriteThrough(): WriteThrough {
  const [say, status] = useSay();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (clipId: string, task: Task, options?: WriteOptions): Promise<void> => {
      const state = sceneStore.get();
      if (state.scene === null || state.root === null) {
        options?.onDone?.(false);
        return;
      }
      const target = targetOf(state.root);
      if (target === null) {
        options?.onDone?.(false);
        return;
      }
      setBusy(true);
      try {
        const message = await enqueueWrite(target, clipId, task, {
          getState: () => sceneStore.get(),
          findClip: (scene, clipId) => findClip(scene as Scene, clipId),
          loadScene,
          applyReload: (scene, hashes) =>
            sceneStore.set((prev) => ({ ...prev, scene: scene as Scene, hashes, loading: false, error: null })),
        });
        dismissError();
        if (options?.quiet === true) say(undefined);
        else say(message);
        options?.onDone?.(true);
      } catch (error) {
        const message = explainFailure(error);
        say(message);
        // 409 重读重试一次仍失败：横幅给「重试」，再走一遍队列（重读拿新 hash）。
        publishError(message, () => void run(clipId, task, options));
        options?.onDone?.(false);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  return { run, status, busy };
}
