// 一条编辑落盘的骨架（从 `useEditClip` 抽出来的，2026-12-15）：字幕坞来了第三个调用方。
//
// 顺序是这一层的全部意义，抄三遍迟早有一份写反：
//   1. 用**当前 store 里的 scene** 找 clip（不是坞传进来的旧快照）；
//   2. 写盘成功之后才更新 store——先改内存再写盘，写失败时屏幕上已经变了；
//   3. 用后端写回的文档替换内存（`commit...` 已经校验过），不是本地 patch 的结果。
//
// 抽出后 `useEditClip`（行为块）与 `useSubEdit`（字幕块）各自只剩"哪条 commit、成功说哪句话"。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { findClip } from '../../lookup.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import { useSay } from '../status.ts';

type Clip = Exclude<ReturnType<typeof findClip>['clip'], null>;

/** 写盘要做的事：拿到当前 clip / 文件 / target / base，返回"成功之后那句话"。 */
export type Task = (args: {
  readonly clip: Clip;
  readonly file: string;
  readonly target: WriterTarget;
  readonly base: string | undefined;
}) => Promise<string>;

export interface WriteThrough {
  /** 失败不抛：错误文案进 `status`（坞只显示）。 */
  readonly run: (clipId: string, task: Task) => Promise<void>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useWriteThrough(): WriteThrough {
  const [say, status] = useSay();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (clipId: string, task: Task): Promise<void> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return;
    const target = targetOf(state.root);
    if (target === null) return;
    setBusy(true);
    try {
      const { clip, file } = findClip(state.scene, clipId);
      say(await task({ clip, file, target, base: state.hashes[file] }));
    } catch (error) {
      say(`没写进去：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  return { run, status, busy };
}