// 橡皮两档的纯操作（整笔删 / 精细追加擦除掩码）：
// 会话里还没落盘的笔迹和已落盘部件共用这一套，别在 hook 里各写一份命中/追加逻辑。
//
// 坐标口径与传入的 `ops` 一致（调用方负责把指针换算到同一套坐标）。
import type { Stroke } from './fig-strokes.ts';
import { hasPaintedStroke, isEraseStroke, pruneLeadingMasks } from './fig-strokes.ts';
import { strokeNear } from './fig-stroke-hit.ts';
import type { Pt } from './fig-stroke-hit.ts';

/** 整笔档：擦掉命中的颜料笔，保留有效擦除掩码；没碰到返回原数组引用与 changed=false。 */
export function eraseWholeOps(
  ops: readonly Stroke[],
  point: Pt,
  radius: number,
  minHalf = 0,
): { readonly ops: readonly Stroke[]; readonly changed: boolean } {
  if (!hasPaintedStroke(ops)) return { ops, changed: false };
  const kept = ops.filter((stroke) => isEraseStroke(stroke) || !strokeNear(stroke, point, radius, minHalf));
  if (kept.length === ops.length) return { ops, changed: false };
  return { ops: pruneLeadingMasks(kept), changed: true };
}

/** 精细档起笔：光标圈命中有颜料笔时造一条直径 2*radius 的擦除掩码；没命中返回 null。
 *  单点点击时保留两个相同点（schema 至少 2 点），渲染端会把重合点当成圆头点处理。 */
export function beginFineCut(ops: readonly Stroke[], point: Pt, radius: number): Stroke | null {
  if (!hasPaintedStroke(ops)) return null;
  const hit = ops.some((stroke) => !isEraseStroke(stroke) && strokeNear(stroke, point, radius, 0));
  if (!hit) return null;
  return {
    color: '#000000',
    width: radius * 2,
    erase: true,
    points: [[point[0], point[1]], [point[0], point[1]]],
  };
}

/** 精细档延续：拖动距离超过 `minStep`（世界单位）才追加点，返回同一引用表示没变。
 *  起笔那两个重合点会在第一次真正移动时替换成 [起点, 新点]，避免路径前面多一段零长度线段。 */
export function extendCut(cut: Stroke, point: Pt, minStep = 0): Stroke {
  const pts = cut.points;
  const last = pts[pts.length - 1]!;
  const step = Math.max(minStep, 1e-6);
  if (Math.hypot(point[0] - last[0], point[1] - last[1]) <= step) return cut;
  const first = pts[0]!;
  const duplicateStart = pts.length === 2 && pts[1]![0] === first[0] && pts[1]![1] === first[1];
  const nextPoints: [number, number][] = duplicateStart
    ? [[first[0], first[1]], [point[0], point[1]]]
    : [...pts.map(([x, y]) => [x, y] as [number, number]), [point[0], point[1]]];
  return { ...cut, points: nextPoints };
}