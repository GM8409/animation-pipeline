// 字幕的落盘入口（与 `commit-add` / `commit-remove` 同一形状、同一条出口 `commitClip`）
//
// 为什么单独一个文件而不是往 `commit-add.ts` / `commit-remove.ts` 里塞：那两个的命名与导出
// 都是"行为块"的口径（`NewBehavior` / `patch.add`）。字幕走的是 `patch-subs`，两边唯一的
// 共同点只有 `commitClip`，混在一起会让下一个人以为字幕是一族行为。
import type { Clip } from '../../contract/schema/clip.ts';
import { commitClip } from './commit-clip.ts';
import type { CommitResult } from './commit-clip.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { addSub, patchSub, removeSub } from './patch-subs.ts';
import type { NewSub, SubPatch } from './patch-subs.ts';

/** 加一块字幕：一条 `/op`，撤销一次整块消失。 */
export async function commitAddSub(target: WriterTarget, file: string, clip: Clip, sub: NewSub, base?: string): Promise<CommitResult> {
  return await commitClip(target, file, addSub(clip, sub), base, clip);
}

/** 改一块字幕（拖时间、改文字都走这条）：撤回上一次写盘的那一版。 */
export async function commitPatchSub(target: WriterTarget, file: string, clip: Clip, bid: string, patch: SubPatch, base?: string): Promise<CommitResult> {
  return await commitClip(target, file, patchSub(clip, bid, patch), base, clip);
}

/** 删一块字幕。 */
export async function commitRemoveSub(target: WriterTarget, file: string, clip: Clip, bid: string, base?: string): Promise<CommitResult> {
  return await commitClip(target, file, removeSub(clip, bid), base, clip);
}