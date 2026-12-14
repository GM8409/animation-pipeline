// 改段长的落盘入口（走同一条 `commitClip`）。
//
// 段长会连带夹住块，所以写盘之前**先在本地算一遍**（`setClipDuration`）：
// 冲突、段太短、没变——三种情况都在这里报，不用等 `/op` 回来。
// `squeezed` 要一路带到回执里：缩段把三块挤到段尾，人得知道自己刚才动了什么。
import type { Clip } from '../../contract/schema/clip.ts';
import { commitClip } from './commit-clip.ts';
import type { CommitResult } from './commit-clip.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { setClipDuration } from './patch-duration.ts';

export interface DurationCommit extends CommitResult {
  readonly squeezed: number;
}

export async function commitClipDuration(
  target: WriterTarget,
  file: string,
  clip: Clip,
  duration: number,
  base?: string,
): Promise<DurationCommit> {
  const { clip: next, squeezed } = setClipDuration(clip, duration);
  const result = await commitClip(target, file, next, base, clip);
  return { ...result, squeezed };
}