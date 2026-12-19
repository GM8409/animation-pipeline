// 改盒（M2-05 起）：把"盒变了之后部件里哪些东西要跟着走"收在一处。
// 平移 / 缩放都走这里，预览（`withBox`）与落盘（`editPartOf`）共用同一份算式。
import type { Box } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';
import { fitStrokes } from './fig-strokes.ts';
import { remapTextureRect } from './fig-texture.ts';
import round4 from '../round.ts';

/**
 * 把部件 `part` 的盒换成 `box`，并按旧盒 → 新盒重映射几何 / 笔迹：
 * - 支点：平移（宽高不变）跟着搬，缩放不动（draw `instMove` / `instScale` 同口径）；
 * - `shape` 显式点集：仿射缩放（含圆角，形状不变）；
 * - `paint` 手绘实例 / 任意 `shape` 挂的笔迹：`fitStrokes` 一起缩放。
 */
export function reboxPart(part: Part, box: Box): Part {
  const old = part.box;
  const sameSize = Math.abs(old.w - box.w) < 1e-6 && Math.abs(old.h - box.h) < 1e-6;
  const dx = box.x + box.w / 2 - (old.x + old.w / 2);
  const dy = box.y + box.h / 2 - (old.y + old.h / 2);
  const moved: { pivot?: [number, number] } =
    part.pivot !== undefined && sameSize ? { pivot: [round4(part.pivot[0] + dx), round4(part.pivot[1] + dy)] } : {};
  const paint = part.paint;
  if (paint.type === 'shape' && paint.points !== undefined) {
    const sx = box.w / old.w;
    const sy = box.h / old.h;
    const points = paint.points.map(([px, py]): [number, number] => [box.x + (px - old.x) * sx, box.y + (py - old.y) * sy]);
    const strokes = paint.strokes?.length ? fitStrokes(paint.strokes, old, box) : paint.strokes;
    const texture = remapTextureRect(paint.texture, old, box);
    return { ...part, box, ...moved, paint: { ...paint, points, strokes, ...(texture === undefined ? {} : { texture }) } };
  }
  if (paint.type === 'paint') {
    // 手绘笔迹是盒局部坐标（原点 0,0），旧/新盒都按 0 起点重映射，不能把新盒原点写进局部点里。
    const from = { x: 0, y: 0, w: old.w, h: old.h };
    const to = { x: 0, y: 0, w: box.w, h: box.h };
    return { ...part, box, ...moved, paint: { ...paint, strokes: fitStrokes(paint.strokes, from, to) } };
  }
  if (paint.type === 'shape' && (paint.strokes?.length || paint.texture !== undefined)) {
    const strokes = paint.strokes?.length ? fitStrokes(paint.strokes, old, box) : paint.strokes;
    const texture = remapTextureRect(paint.texture, old, box);
    return { ...part, box, ...moved, paint: { ...paint, strokes, ...(texture === undefined ? {} : { texture }) } };
  }
  return { ...part, box, ...moved };
}
