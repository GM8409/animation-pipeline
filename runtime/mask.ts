// B4b · 挖洞蒙版：世界 − 视口 = 四个矩形（arch-3 F2；todo-5 假设 1）
//
// 不用 `globalCompositeOperation = 'destination-out'`：那要多一层 canvas + 一套绘制顺序纪律，
// happy-dom 还测不了。世界与视口都是矩形，差集正好是四块（上 / 下 / 左 / 右），
// 四数 fillRect 就能画出来，而且这个函数可以单独单测。
//
// 三个边界在这里断，不留给画的人：
//   1. 视口完全在世界里 → 四块都非空；
//   2. 视口压到世界边 → 那一边的块宽/高为 0，**丢掉**而不是画一个零尺寸矩形
//      （零尺寸在某些实现里会留下 1 px 缝）；
//   3. 视口完全在世界外 → 世界整块压暗，返回 `[world]`。
import type { Box } from '../contract/types.ts';
import round4 from './round.ts';

const snap = (rect: Box): Box => ({
  x: round4(rect.x),
  y: round4(rect.y),
  w: round4(rect.w),
  h: round4(rect.h),
});

const nonEmpty = (rect: Box): boolean => round4(rect.w) > 0 && round4(rect.h) > 0;

/**
 * `view` 之外、`world` 之内的四块矩形（用于把视口外压暗）。
 * 顺序固定：上、下、左、右——单测按顺序比，画的时候也按这个顺序，改顺序要一起改。
 */
export function maskRects(world: Box, view: Box): readonly Box[] {
  if (world.w <= 0 || world.h <= 0) {
    throw new Error(`世界矩形的宽高必须为正：${world.w}×${world.h}`);
  }
  if (view.w <= 0 || view.h <= 0) {
    throw new Error(`视口矩形的宽高必须为正：${view.w}×${view.h}`);
  }

  const left = Math.max(world.x, view.x);
  const top = Math.max(world.y, view.y);
  const right = Math.min(world.x + world.w, view.x + view.w);
  const bottom = Math.min(world.y + world.h, view.y + view.h);
  const worldRight = world.x + world.w;
  const worldBottom = world.y + world.h;

  // 没有交集（或只剩一条线/一个点）：整块世界都该压暗。
  if (!(right > left) || !(bottom > top)) return [snap(world)];

  return [
    { x: world.x, y: world.y, w: world.w, h: top - world.y }, // 上
    { x: world.x, y: bottom, w: world.w, h: worldBottom - bottom }, // 下
    { x: world.x, y: top, w: left - world.x, h: bottom - top }, // 左
    { x: right, y: top, w: worldRight - right, h: bottom - top }, // 右
  ]
    .filter(nonEmpty)
    .map(snap);
}
