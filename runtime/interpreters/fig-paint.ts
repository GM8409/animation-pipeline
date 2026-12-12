// B8l · 非蒙干部件的落笔（path / text / media，以及没有逐点权重的几何）
//
// 从 `fig.ts` 切出来只为压 400 行硬线；它仍在 `runtime/interpreters/` 下，是解释器私有区。
// 几何实例的蒙皮 mesh 不在这里：那条路由 `drawFig` 按蒙皮后的点直接画。
import type { Raster } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';
import { shapeMeshOf } from './fig-shape.ts';

/** 画一个已经处在骨帧里的部件。 */
export function paintFramePart(part: Part, raster: Raster, label: string | undefined): void {
  const paint = part.paint;
  const box = part.box;

  switch (paint.type) {
    case 'shape':
      if (paint.path === undefined) {
        const mesh = shapeMeshOf(part);
        if (mesh === null) return;
        raster.mesh(mesh.points, mesh.faces, mesh.wires, {
          fill: paint.fill ?? '#000000',
          stroke: paint.stroke,
          lineWidth: paint.lineWidth,
        });
        return;
      }
      raster.path(paint.path, { fill: paint.fill, stroke: paint.stroke, lineWidth: paint.lineWidth });
      return;
    case 'text': {
      // 实例级文案（`type` 写的 content）优先；没写就用原型自己的（静态文案）。
      // `undefined` 与 `''` 是两件事：前者"没覆盖"，后者"明确画空"。
      const text = label ?? paint.text;
      if (text === '') return;
      const anchorX =
        paint.align === 'center'
          ? box.x + box.w / 2
          : paint.align === 'right'
            ? box.x + box.w
            : box.x;
      raster.text(text, anchorX, box.y + box.h / 2, {
        align: paint.align ?? 'left',
        font: `${paint.fontSize}px sans-serif`,
        color: paint.fill ?? '#000000',
      });
      return;
    }
    default:
      // media 在 createFig 就被拒了；走到这里说明有人绕过了那份检查。
      throw new Error(`部件 "${part.id}" 是 media 画法：B1 的 fig 解释器拿不到像素`);
  }
}
