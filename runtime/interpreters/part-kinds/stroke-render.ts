// 手绘笔迹的 Canvas 落笔（从 `fig-paint.ts` 拆出，供 shape / paint 两种画法共用）。
// 一笔拼一条 SVG path 一次描边；有擦除掩码时先画进隔离层再 destination-out 合回。
import type { Raster } from '../../../contract/types.ts';

type StrokeOp = {
  readonly color: string;
  readonly width: number;
  readonly alpha?: number;
  readonly erase?: true;
  readonly points: readonly (readonly [number, number])[];
};

function strokeD(points: readonly (readonly [number, number])[]): string {
  if (points.length === 0) return '';
  const d = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');
  const [x0, y0] = points[0]!;
  if (points.every(([x, y]) => x === x0 && y === y0)) return `${d} L ${x0 + 0.001} ${y0}`;
  return d;
}

function paintStroke(raster: Raster, stroke: StrokeOp): void {
  raster.save();
  if (stroke.alpha !== undefined && stroke.alpha !== 1) raster.alpha(stroke.alpha);
  raster.path(strokeD(stroke.points), { stroke: stroke.color, lineWidth: stroke.width });
  raster.restore();
}

/**
 * 有序笔迹 + 橡皮掩码：没有 erase 时直接逐笔描到主画布；有 erase 时把这件笔迹单独画进隔离层，
 * 擦除笔在隔离层里 destination-out，合回来时只挖掉这件自己的颜料，不会伤到背景/别的部件。
 * 后面的颜料笔按数组顺序还能把洞盖回来。
 */
export function paintStrokeOps(raster: Raster, strokes: readonly StrokeOp[]): void {
  const hasErase = strokes.some((stroke) => stroke.erase === true);
  if (!hasErase) {
    for (const stroke of strokes) paintStroke(raster, stroke);
    return;
  }
  if (raster.isolate === undefined || raster.cutPath === undefined) {
    throw new Error('当前 Raster 未实现 isolate/cutPath：无法渲染擦除掩码（不能静默丢掉挖洞）');
  }
  raster.isolate((layer) => {
    const cutPath = layer.cutPath;
    if (cutPath === undefined) throw new Error('当前 Raster 的 isolate 临时层未实现 cutPath：无法渲染擦除掩码');
    for (const stroke of strokes) {
      if (stroke.erase === true) {
        cutPath.call(layer, strokeD(stroke.points), stroke.width);
      } else {
        paintStroke(layer, stroke);
      }
    }
  });
}