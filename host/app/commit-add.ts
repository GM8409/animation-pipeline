// 「加一块」的落盘入口（2026-12-15 从 `commit.ts` 拆出来的第二件）。
//
// 拆的理由和 `patch-add.ts` 同一条：`commit.ts` 的导出撞了 8 个的硬线，而"造一条新块并写盘"
// 是一条独立的口径（它只经过 `patch-add.addBehavior`，不碰改 / 删 / 姿态）。
// 写盘仍然走 `commit-clip.commitClip` 这一条出口——拆出来不等于另开一条路。
import type { Clip } from '../../contract/schema/clip.ts';
import { commitClip } from './commit-clip.ts';
import type { CommitResult } from './commit-clip.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { addBehavior } from './patch-add.ts';
import type { NewBehavior } from './patch-add.ts';

/** 加一条行为块（`add.behavior`）：一条 `/op`，撤销一次整块消失。 */
export async function commitAddBlock(
  target: WriterTarget,
  file: string,
  clip: Clip,
  block: NewBehavior,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, addBehavior(clip, block), base, clip);
}
