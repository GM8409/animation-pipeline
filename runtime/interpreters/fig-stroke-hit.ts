// 手绘笔迹命中（整笔 / 精细橡皮共用）：只做点-线段距离判断，不改笔迹。
//
// 坐标口径与传入的 `stroke` 一致（部件原型坐标 / 盒局部坐标由调用方先换算好）。
import type { Stroke } from './fig-strokes.ts';

export type Pt = readonly [number, number];

/** 点到线段的距离（draw `geometry.js` 的同一条）。 */
export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy);
}

/** 笔迹命中：任一段落在"橡皮半径 + 半线宽"内就算擦到（draw `strokeHit`）。
 *  `minHalf` 是 1.5 屏幕 px 换算到当前坐标系的长度（高分屏 / 放大编辑时不能按 1.5 个世界单位算，
 *  否则整笔橡皮的识别范围会在高倍缩放下大出一大圈）。 */
export function strokeNear(stroke: Stroke, point: Pt, radius: number, minHalf = 0): boolean {
  const tol = radius + Math.max(minHalf, stroke.width / 2);
  const pts = stroke.points;
  if (pts.length < 2) return false;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (distToSeg(point[0], point[1], a[0], a[1], b[0], b[1]) <= tol) return true;
  }
  return false;
}