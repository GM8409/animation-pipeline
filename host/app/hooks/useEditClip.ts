// B3c · 编辑一条行为并落盘（壳里唯一调 `commit...` 的地方）
//
// 三件事按顺序，顺序错了会留下"看起来改了"的假象：
//   1. 用**当前 store 里的 scene** 找 clip（不是坞传进来的旧快照）；
//   2. 写盘成功之后才更新 store——先改内存再写盘，写失败时屏幕上已经变了；
//   3. 用后端写回的文档替换内存（`commit...` 已经校验过），不是本地 patch 的结果。
//
// 四种编辑（改 / 加 / 删 / 复位姿态）走同一条骨架：取 target → 找 clip → 写盘 → land → 说一句。
// 2026-12-15 把这条骨架收进 `writeThrough`，四个入口只剩"哪条 commit、成功说哪句话"。
import { useCallback, useState } from 'react';
import { sceneStore } from '../state.ts';
import { landClip } from './land.ts';
import { targetOf } from '../openProject.ts';
import { commitBehavior, commitClearPose } from '../commit.ts';
import { commitAddBlock } from '../commit-add.ts';
import { commitRemoveBlock } from '../commit-remove.ts';
import { findClip } from '../lookup.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { NewBehavior } from '../patch-add.ts';

export interface EditHandle {
  /** 改一条行为的 `at` / `dur`。失败不抛，写进 `status`（坞只显示）。 */
  readonly edit: (clipId: string, bid: string, patch: BehaviorPatch) => Promise<void>;
  /** 加一条行为块（`add.behavior`）：选实例 → 选动作 → 落盘。 */
  readonly add: (clipId: string, block: NewBehavior) => Promise<void>;
  /** 删一条行为块：删错了 Ctrl+Z 能整块还原（before 进了撤销栈）。 */
  readonly remove: (clipId: string, bid: string) => Promise<void>;
  /** 复位姿态（F7）：删掉这一段全部 `pose:<骨>`。返回删了几块（0 = 没写盘）。 */
  readonly clearPose: (clipId: string) => Promise<number>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

/** 写盘成功之后那句话由每个入口自己给（"已加一块 move"，"已删一块 b2"…）。 */
type Task = (args: { readonly clip: Exclude<ReturnType<typeof findClip>['clip'], null>; readonly file: string; readonly target: WriterTarget; readonly base: string | undefined }) => Promise<string>;

export function useEditClip(): EditHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const writeThrough = useCallback(async (clipId: string, task: Task): Promise<void> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return;
    const target = targetOf(state.root);
    if (target === null) return;
    setBusy(true);
    try {
      const { clip, file } = findClip(state.scene, clipId);
      setStatus(await task({ clip, file, target, base: state.hashes[file] }));
    } catch (error) {
      setStatus(`没写进去：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  const edit = useCallback(
    (clipId: string, bid: string, patch: BehaviorPatch) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitBehavior(target, file, clip, bid, patch, base);
        landClip(file, result.clip, result.hash);
        return `已写入 ${file}（${result.ms} ms）`;
      }),
    [writeThrough],
  );

  const add = useCallback(
    (clipId: string, block: NewBehavior) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitAddBlock(target, file, clip, block, base);
        landClip(file, result.clip, result.hash);
        // 落点必须说出来：段尾挤不下时块会回到段首（`freeStartOf` 的兜底），
        // 只说"已加一块"的话人会去播放头那儿找，以为没加上。
        return `已加一块 ${block.action} · ${block.at}s 起（${result.ms} ms）`;
      }),
    [writeThrough],
  );

  const remove = useCallback(
    (clipId: string, bid: string) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitRemoveBlock(target, file, clip, bid, base);
        landClip(file, result.clip, result.hash);
        return `已删一块 ${bid}（${result.ms} ms）`;
      }),
    [writeThrough],
  );

  // 复位姿态例外：它要交回"删了几块"给坞（0 = 没写盘，坞据此别说"已复位"），骨架交不出这个数。
  const clearPose = useCallback(async (clipId: string): Promise<number> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return 0;
    const target = targetOf(state.root);
    if (target === null) return 0;
    setBusy(true);
    try {
      const { clip, file } = findClip(state.scene, clipId);
      const result = await commitClearPose(target, file, clip, state.hashes[file]);
      if (result.written === null) {
        setStatus('这一段本来就没有姿态块：什么都没写');
        return 0;
      }
      const written = result.written;
      landClip(file, written.clip, written.hash);
      setStatus(`已复位姿态：删掉 ${result.removed} 块（${written.ms} ms）`);
      return result.removed;
    } catch (error) {
      setStatus(`没写进去：${error instanceof Error ? error.message : String(error)}`);
      return 0;
    } finally {
      setBusy(false);
    }
  }, []);

  return { edit, add, remove, clearPose, status, busy };
}

