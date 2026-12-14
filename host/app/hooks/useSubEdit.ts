// 字幕的三件编辑（加 / 改 / 删），与 `useEditClip` 共用 `useWriteThrough` 那条骨架。
//
// 为什么不再并进 `useEditClip`：那一个已经是"行为块"的口径（`NewBehavior`、`commitAddBlock`），
// 而字幕走 `patch-subs`。混在一起之后，`onRemove` 到底是删行为块还是删字幕块就没法从签名看出来。
//
// 加完一块的行为照抄 `useAddBlock`（选中它 + 播放头跳到块中间）：这两条都是"加完看不见"的解药。
import { useCallback } from 'react';
import { landClip } from './land.ts';
import { useWriteThrough } from './write-through.ts';
import { commitAddSub, commitPatchSub, commitRemoveSub } from '../commit-subs.ts';
import { nextSubBid } from '../patch-subs.ts';
import type { NewSub, SubPatch } from '../patch-subs.ts';
import { textBlocksOf } from '../../../runtime/channels.ts';
import { dispatchSession } from '../commands.ts';

export interface SubEditHandle {
  readonly add: (clipId: string, sub: NewSub) => Promise<void>;
  readonly patch: (clipId: string, bid: string, patch: SubPatch) => Promise<void>;
  readonly remove: (clipId: string, bid: string) => Promise<void>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useSubEdit(clipStart = 0): SubEditHandle {
  const { run: writeThrough, status, busy } = useWriteThrough();

  const add = useCallback(
    (clipId: string, sub: NewSub) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        // bid 在写盘前算：`addSub` 内部算的是同一个值（同一份 clip、同一套顺延规则），
        // 等回执再找块的话，失败时就没有"刚加的那块"可选了。
        const bid = nextSubBid(clip);
        const result = await commitAddSub(target, file, clip, sub, base);
        landClip(file, result.clip, result.hash);
        dispatchSession({ k: 'select.bid', bid });
        const landed = textBlocksOf(result.clip).find((block) => block.bid === bid);
        if (landed !== undefined) dispatchSession({ k: 'seek', t: clipStart + landed.at + landed.dur / 2 });
        // 落点要说出来：段尾挤不下时会被夹住，不说的话人会以为没加上。
        return `已加一句字幕 ${bid} · ${landed?.at ?? sub.at}s 起（${result.ms} ms）`;
      }),
    [writeThrough, clipStart],
  );

  const patch = useCallback(
    (clipId: string, bid: string, next: SubPatch) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitPatchSub(target, file, clip, bid, next, base);
        landClip(file, result.clip, result.hash);
        return `已改字幕块 ${bid}（${result.ms} ms）`;
      }),
    [writeThrough],
  );

  const remove = useCallback(
    (clipId: string, bid: string) =>
      writeThrough(clipId, async ({ clip, file, target, base }) => {
        const result = await commitRemoveSub(target, file, clip, bid, base);
        landClip(file, result.clip, result.hash);
        return `已删字幕块 ${bid}（${result.ms} ms）`;
      }),
    [writeThrough],
  );

  return { add, patch, remove, status, busy };
}