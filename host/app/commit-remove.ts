// 「删一块」的写盘入口：与 `commit-add.ts` 对称。
//
// 走同一条 `commitClip` 出口，并把 `clip` 作为 `before` 交给撤销栈——所以删错了 Ctrl+Z 能整块还原。
import type { Clip } from '../../contract/schema/clip.ts';
import { removeBehavior } from './patch-remove.ts';
import { commitClip } from './commit-clip.ts';
import type { CommitResult } from './commit-clip.ts';
import type { WriterTarget } from '../store/dispatch.ts';

export async function commitRemoveBlock(
  target: WriterTarget,
  file: string,
  clip: Clip,
  bid: string,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, removeBehavior(clip, bid), base, clip);
}
