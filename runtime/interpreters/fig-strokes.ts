// 手绘笔迹（M2-01，draw 的 `kind:'paint'` 实例）
//
// 一个手绘实例 = 一批笔迹；笔迹点写在部件 `box` 的局部坐标里（左上为 0,0），
// 和几何实例共用同一条"骨帧 → 盒"的渲染链，因此整件移动 / 缩放 / 旋转都走现成的路，
// 不需要第二套变换。底层几何在 `fig-stroke-ops.ts`；按画法读 / 追加走 part-kind 注册表。
import type { Part } from '../../contract/schema/fig.ts';
import type { Stroke } from './fig-stroke-ops.ts';
import { partKindOf } from './part-kind.ts';

export type { Stroke };
export { hasPaintedStroke, pruneLeadingMasks, strokeBoxOf, shiftStrokes, fitStrokes, makeStrokePart } from './fig-stroke-ops.ts';

/**
 * 部件里全部手绘操作（颜料笔 + 擦除掩码），统一换成**部件所在坐标系**（原型 / 骨局部）：
 * - `paint` 实例内部存盒局部坐标，这里补回盒原点；
 * - `shape` 上挂的笔迹本来就写在同一套坐标里，原样返回。
 * host / 编辑 / 渲染任何要读笔迹的地方都走这一条，别各自记坐标口径。
 */
export function strokesOfPart(part: Part): readonly Stroke[] {
  return partKindOf(part.paint).strokes?.read(part) ?? [];
}

/**
 * 往一块已有部件上追加笔迹（draw `finishPaint` 的两条分支）：
 * - 手绘实例：合并后重算包围盒，整件笔迹重新落到新盒原点；
 * - 几何实例：笔迹挂在 `paint.strokes`，几何盒不动（draw 也不为笔迹撑盒）。
 *
 * `extra` 用**部件所在坐标系**（与 `part.box` 同一套：原型 / 骨局部）。
 */
export function appendStrokes(part: Part, extra: readonly Stroke[]): Part {
  if (extra.length === 0) return part;
  const handlers = partKindOf(part.paint).strokes;
  if (handlers === null) throw new Error(`部件 "${part.id}" 是 ${part.paint.type} 画法：不能挂手绘笔迹`);
  return handlers.append(part, extra);
}