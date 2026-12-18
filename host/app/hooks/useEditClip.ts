// B3c · 编辑一条行为并落盘（壳里唯一调 `commit...` 的地方）
//
// 三件事按顺序，顺序错了会留下"看起来改了"的假象：
//   1. 用**当前 store 里的 scene** 找 clip（不是坞传进来的旧快照）；
//   2. 写盘成功之后才更新 store——先改内存再写盘，写失败时屏幕上已经变了；
//   3. 用后端写回的文档替换内存（`commit...` 已经校验过），不是本地 patch 的结果。
//
// 四种编辑（改 / 加 / 删 / 复位姿态）走同一条骨架：取 target → 找 clip → 写盘 → land → 说一句。
// 2026-12-15 把这条骨架收进 `writeThrough`，四个入口只剩"哪条 commit、成功说哪句话"。
import { useCallback } from 'react';
import { landClip } from './land.ts';
import { useWriteThrough } from './write-through.ts';
import type { WriteOptions } from './write-through.ts';
import { commitBehavior, commitClearPose } from '../commit.ts';
import { commitAddBlock } from '../commit-add.ts';
import { commitRemoveBlock } from '../commit-remove.ts';
import { commitClipDuration } from '../commit-duration.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { NewBehavior } from '../patch-add.ts';

export interface EditHandle {
  /** 改一条行为的 `at` / `dur`。失败不抛，写进 `status`（坞只显示）。 */
  readonly edit: (clipId: string, bid: string, patch: BehaviorPatch, options?: WriteOptions) => Promise<void>;
  /** 加一条行为块（`add.behavior`）：选实例 → 选动作 → 落盘。 */
  readonly add: (clipId: string, block: NewBehavior) => Promise<void>;
  /** 删一条行为块：删错了 Ctrl+Z 能整块还原（before 进了撤销栈）。 */
  readonly remove: (clipId: string, bid: string) => Promise<void>;
  /** 复位姿态（F7）：删掉这一段全部 `pose:<骨>`。返回删了几块（0 = 没写盘）。 */
  readonly clearPose: (clipId: string) => Promise<number>;
  /** 改段长：缩段会夹住越界的块（`patch-duration`），拉长不动块。 */
  readonly setDuration: (clipId: string, duration: number) => Promise<void>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

/** 写盘成功之后那句话由每个入口自己给（"已加一块 move"，"已删一块 b2"…）。 */
export function useEditClip(): EditHandle {
  const { run: writeThrough, status, busy } = useWriteThrough();

  const edit = useCallback(
    (clipId: string, bid: string, patch: BehaviorPatch, options?: WriteOptions) =>
      writeThrough(
        clipId,
        async ({ clip, file, target, base }) => {
          const result = await commitBehavior(target, file, clip, bid, patch, base);
          landClip(file, result.clip, result.hash);
          const grown = result.clip.duration > clip.duration ? `，段长延到 ${result.clip.duration}s` : '';
          return `已写入 ${file}${grown}（${result.ms} ms）`;
        },
        options,
      ),
    [writeThrough],
  );

  const add = useCallback(
    (clipId: string, block: NewBehavior) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitAddBlock(target, file, clip, block, base);
        landClip(file, result.clip, result.hash);
        // 落点必须说出来：段尾挤不下时块会回到段首（`freeStartOf` 的兜底），
        // 只说"已加一块"的话人会去播放头那儿找，以为没加上。
        const grown = result.clip.duration > clip.duration ? `，段长延到 ${result.clip.duration}s` : '';
        return `已加一块 ${block.action} · ${block.at}s 起${grown}（${result.ms} ms）`;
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

  // 复位姿态例外：它要交回"删了几块"给坞（0 = 没写盘，坞据此别说"已复位"），
  // 骨架本身只交回一句话，所以这里在闭包里接一个数出来。
  const clearPose = useCallback(
    async (clipId: string): Promise<number> => {
      let removed = 0;
      await writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitClearPose(target, file, clip, base);
        if (result.written === null) {
          removed = 0;
          return '这一段本来就没有姿态块：什么都没写';
        }
        removed = result.removed;
        landClip(file, result.written.clip, result.written.hash);
        return `已复位姿态：删掉 ${result.removed} 块（${result.written.ms} ms）`;
      });
      return removed;
    },
    [writeThrough],
  );

  // 改段长：缩段会连带夹住块，所以回执要说"改成了几秒"，人才能对上时间轴上段条的宽度。
  const setDuration = useCallback(
    (clipId: string, duration: number) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitClipDuration(target, file, clip, duration, base);
        landClip(file, result.clip, result.hash);
        // 夹了几块必须说出来：缩段把三块挤到段尾，不说的话人只会看到"画面变了但没道理"。
        // 拉长也要说一句"块不动"——不然改回原长度却没恢复，人以为坏了（只有 Ctrl+Z 能回）。
        const tail = result.squeezed > 0 ? `，夹住 ${result.squeezed} 块` : clip.duration > result.clip.duration ? '' : '，块不跟着变';
        return `段 ${result.clip.id} 改成 ${result.clip.duration}s${tail}（${result.ms} ms）`;
      }),
    [writeThrough],
  );

  return { edit, add, remove, clearPose, setDuration, status, busy };
}

