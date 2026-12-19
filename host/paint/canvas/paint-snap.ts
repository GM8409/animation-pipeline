// 创建多边形的点吸附：候选点来自**已有几何实例的显式点集**。
//
// draw 的 `create.js:311-333`：只收可见图层里的 geo shapes，再按 `screen(instVisualPoint(...))`
// 换成屏幕点；`shapekit.js:250` 用 9px 屏幕容差找最近。这里保留同一口径，只把
// "屏幕距离"换算成当前的骨局部距离，避免把相机缩放带进创建事件。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { partAbilitiesOf, partPointsOf } from '../../../runtime/interpreters/part-kind.ts';
import { partPointsInSpaceOf, skinFramesOf } from '../../../runtime/interpreters/fig-skin.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

export interface SnapPoint {
  readonly x: number;
  readonly y: number;
}

/** 所有能吸附的世界点：有显式 `points` 的几何实例才算，紧凑 box 矩形不参与。 */
export function snapPointsOf(proto: FigProto): SnapPoint[] {
  const unit = proto.unit ?? 1;
  const skin = skinFramesOf(proto, {});
  const out: SnapPoint[] = [];
  for (const part of proto.parts) {
    if (!partAbilitiesOf(part).geometry || partPointsOf(part) === undefined) continue;
    for (const [x, y] of partPointsInSpaceOf(part, skin, unit)) out.push({ x, y });
  }
  return out;
}

/** 最近候选点；`tol` 与候选点同坐标空间（这里用骨局部，创建事件已换算）。 */
export function nearestSnap(
  candidates: readonly SnapPoint[],
  point: SnapPoint,
  tol: number,
): SnapPoint | null {
  let best: SnapPoint | null = null;
  let bestD = tol * tol;
  for (const candidate of candidates) {
    const dx = candidate.x - point.x;
    const dy = candidate.y - point.y;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      bestD = d;
      best = candidate;
    }
  }
  return best;
}
