// 蒙皮部件绘制：单帧网格直填，或填色垫底 + 静息位图/蒙皮手绘按三角网变形 + 描边压最上面。
// 从 `fig.ts` 拆出以压住该文件尺寸上限；绘制顺序与原内联分支一致。
import type { Raster } from '../../contract/types.ts';
import type { FigProto } from '../../contract/schema/fig.ts';
import { skinMeshOf } from './fig-skin.ts';
import { shapeMeshOf } from './fig-shape.ts';
import { paintTexturedMesh } from './fig-texture.ts';

export function drawSkinnedPart(
  proto: FigProto,
  part: FigProto['parts'][number],
  skin: Parameters<typeof skinMeshOf>[1],
  unit: number,
  raster: Raster,
  alpha: number,
): void {
  const mesh = skinMeshOf(part, skin, unit);
  if (mesh === null) return;
  const paint = part.paint as Extract<FigProto['parts'][number]['paint'], { type: 'shape' }>;
  raster.save();
  if (alpha !== 1) raster.alpha(alpha);
  const composited = paint.texture !== undefined || (paint.strokes?.length ?? 0) > 0;
  if (!composited) {
    raster.mesh(mesh.points, mesh.faces, mesh.wires, {
      fill: paint.fill ?? '#000000',
      stroke: paint.stroke,
      // 样式描边是渲染口径：传屏幕 CSS px，不乘 unit、不跟世界/相机缩放走。
      lineWidthPx: paint.lineWidth ?? 1,
    });
  } else {
    // 填色垫底 → 静息位图 + 蒙皮手绘按三角网变形盖上去 → 样式描边 / 线框压最上面。
    const rest = shapeMeshOf(part);
    raster.mesh(mesh.points, mesh.faces, [], { fill: paint.fill ?? '#000000' });
    if (rest !== null) paintTexturedMesh(raster, part, rest.points, mesh.points, rest.faces, { includeStrokes: true }, rest.tris ?? mesh.tris);
    raster.mesh(mesh.points, mesh.faces, mesh.wires, {
      fill: 'transparent',
      stroke: paint.stroke,
      lineWidthPx: paint.lineWidth ?? 1,
    });
  }
  raster.restore();
}