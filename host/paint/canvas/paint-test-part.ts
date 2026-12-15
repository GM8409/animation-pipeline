// 实测用的"这件部件现在在世界哪儿"：取四角平均（含骨帧、`unit`、`rot`），交给 `__paintPart`。
// 单独成件是为了让 `usePaintScene` 不因为多一个 import 和一段箭头函数去挤 80 行硬线。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { partHandlesOf } from './paint-geom.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

export function testPartCenterOf(proto: FigProto): (partId: string) => { x: number; y: number } | null {
  return (partId) => {
    const handles = partHandlesOf(proto, partId);
    if (handles === null) return null;
    const { corners } = handles;
    return {
      x: corners.reduce((sum, point) => sum + point.x, 0) / corners.length,
      y: corners.reduce((sum, point) => sum + point.y, 0) / corners.length,
    };
  };
}

/** ⑪/⑤ 实测读点：显式点集的骨局部坐标（与渲染同源，不在 Python 复算）。 */
export function testPartPointsOf(
  proto: FigProto,
): (partId: string) => readonly (readonly [number, number])[] | null {
  return (partId) => {
    const handles = partHandlesOf(proto, partId);
    return handles?.local ?? null;
  };
}
