// 方向键微移（M3-08）：抄 draw `edit.js` 的 `nudge` 与 `keys.js` 的 `onArrow` / `#stepPx`。
//
// 三条口径：
//  1. 步长是**屏幕像素**：素材单位 = `px / 视图缩放`（draw 同一句 `dxPx / state.scale`）；
//  2. 对象态挪整块实例：用世界 AABB 加 dx/dy，再走 `box` 那条"盒 → 点集重算"的路；
//     所在层锁着就整批不动（draw 是 `currentLayer().locked` 直接 return，这里按每块判，
//     因为多选可以跨层）；
//  3. 编辑态只挪选中的点：世界方向要按部件自转反算回局部（draw `rotVec(-sh.rot)`），
//     否则转过的部件一按方向键就往斜里跑。
import type { Box } from '../../../contract/types.ts';
import type { PartEdit } from '../../../runtime/interpreters/fig-part.ts';
import { partBoxesOf } from '../../../runtime/interpreters/fig-part.ts';
import { layerIdOf, layersOf } from '../../../runtime/interpreters/layers.ts';
import type { Pose } from '../../../runtime/interpreters/fig-frames.ts';
import round4 from '../../../runtime/round.ts';
import type { FigProto } from '../../../contract/fig-types.ts';

/** draw `#stepPx`：`min=0.1 max=40`，空值 / 非数字回 1。 */
export const NUDGE_MIN = 0.1;
export const NUDGE_MAX = 40;

export function nudgeStepOf(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(NUDGE_MAX, Math.max(NUDGE_MIN, value));
}

/** 屏幕像素 → 素材单位；视图缩放非法时按 1 挡住除零。 */
export function nudgeDeltaOf(dxPx: number, dyPx: number, scale: number): readonly [number, number] {
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return [dxPx / s, dyPx / s];
}

const DEG = Math.PI / 180;

/** 世界方向在转过 `rot` 度的部件里等于哪个局部方向（与 `drawFig` 的 `rotate(rot)` 互逆）。 */
function toLocalDir(dx: number, dy: number, rot: number): readonly [number, number] {
  if (rot === 0) return [dx, dy];
  const a = -rot * DEG;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return [dx * cos - dy * sin, dx * sin + dy * cos];
}

/** 对象态：选中实例整组平移；没有选择 / 全压在锁层 → null。 */
export function nudgeBoxesOf(
  proto: FigProto,
  parts: readonly string[],
  pose: Pose,
  dx: number,
  dy: number,
): PartEdit | null {
  if (parts.length === 0) return null;
  const locked = new Set(layersOf(proto).filter((layer) => layer.locked === true).map((layer) => layer.id));
  const boxes = partBoxesOf(proto, pose);
  const edits: { readonly part: string; readonly box: Box }[] = [];
  for (const id of parts) {
    const hit = boxes.find((item) => item.id === id);
    const target = proto.parts.find((item) => item.id === id);
    if (hit === undefined || target === undefined || locked.has(layerIdOf(proto, target))) continue;
    edits.push({ part: id, box: { x: round4(hit.box.x + dx), y: round4(hit.box.y + dy), w: hit.box.w, h: hit.box.h } });
  }
  return edits.length === 0 ? null : { k: 'boxAll', edits };
}

/** 编辑态：把选中的点整体挪 (dx, dy)（素材单位）；不是几何块 / 没选点 → null。 */
export function nudgePointsOf(
  proto: FigProto,
  part: string | null,
  indices: readonly number[],
  dx: number,
  dy: number,
): PartEdit | null {
  if (part === null || indices.length === 0) return null;
  const target = proto.parts.find((item) => item.id === part);
  if (target === undefined || target.paint.type !== 'shape' || target.paint.points === undefined) return null;
  // 与拖点同一条既有口径（`editableShapeOf`）：带自转的块先归零自转再改点，这里不开口子。
  if ((target.rot ?? 0) !== 0) return null;
  const [lx, ly] = toLocalDir(dx, dy, target.rot ?? 0);
  const points = target.paint.points.map((point, index) =>
    indices.includes(index) ? ([round4(point[0] + lx), round4(point[1] + ly)] as const) : point,
  );
  return { k: 'points', part, points };
}
