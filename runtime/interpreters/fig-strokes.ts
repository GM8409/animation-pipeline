// 手绘笔迹（M2-01，draw 的 `kind:'paint'` 实例）
//
// 一个手绘实例 = 一批笔迹；笔迹点写在部件 `box` 的局部坐标里（左上为 0,0），
// 和几何实例共用同一条"骨帧 → 盒"的渲染链，因此整件移动 / 缩放 / 旋转都走现成的路，
// 不需要第二套变换。这里只放"造 / 量 / 移"三个纯函数。
import type { Box } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';

type PaintPart = Extract<Part['paint'], { type: 'paint' }>;
export type Stroke = PaintPart['strokes'][number];

/** 笔迹包围盒（含半个线宽的出血，否则线会被盒边裁掉半个像素）。 */
export function strokeBoxOf(strokes: readonly Stroke[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const stroke of strokes) {
    const pad = stroke.width / 2;
    for (const [x, y] of stroke.points) {
      x0 = Math.min(x0, x - pad);
      y0 = Math.min(y0, y - pad);
      x1 = Math.max(x1, x + pad);
      y1 = Math.max(y1, y + pad);
    }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0, y: y0, w: Math.max(x1 - x0, 0.0001), h: Math.max(y1 - y0, 0.0001) };
}

/** 笔迹整体平移（整件拖动时用；盒跟着走由调用方写）。 */
export function shiftStrokes(strokes: readonly Stroke[], dx: number, dy: number): Stroke[] {
  return strokes.map((stroke) => ({
    ...stroke,
    points: stroke.points.map(([x, y]) => [x + dx, y + dy] as const),
  }));
}

/**
 * 笔迹按盒变化做仿射重映射（M2-05）：旧盒 → 新盒，点按轴缩放、线宽按等比缩放。
 * draw 的 `applySimilarityToInstance` 是同一支（`st.points = rawPt`、`width *= scale`），
 * 它只支持等比相似变换；这里盒可以非等比拉，线宽取几何平均，避免横拉时线粗到溢出。
 */
export function fitStrokes(strokes: readonly Stroke[], from: Box, to: Box): Stroke[] {
  const sx = to.w / from.w;
  const sy = to.h / from.h;
  const sw = Math.sqrt(Math.abs(sx * sy));
  if (sx === 1 && sy === 1 && from.x === to.x && from.y === to.y) return [...strokes];
  return strokes.map((stroke) => ({
    ...stroke,
    width: stroke.width * sw,
    points: stroke.points.map(([x, y]) => [to.x + (x - from.x) * sx, to.y + (y - from.y) * sy] as const),
  }));
}

/** 造一块手绘部件：`strokes` 以自身包围盒左上为原点，`box` 就是它的包围盒。 */
export function makeStrokePart(
  id: string,
  strokes: readonly Stroke[],
  extra: { readonly name?: string; readonly layer?: string; readonly bone?: string } = {},
): Part {
  if (strokes.length === 0) throw new Error('手绘实例至少要有一笔');
  const box = strokeBoxOf(strokes);
  const local = shiftStrokes(strokes, -box.x, -box.y);
  return {
    id,
    box: { x: box.x, y: box.y, w: box.w, h: box.h },
    ...(extra.name === undefined ? {} : { name: extra.name }),
    ...(extra.layer === undefined ? {} : { layer: extra.layer }),
    ...(extra.bone === undefined ? {} : { bone: extra.bone }),
    paint: { type: 'paint', strokes: local },
  };
}

/** 笔迹点（绝对，相对部件原点）：量盒 / 命中时用。 */
export function strokePointsOf(paint: PaintPart): readonly (readonly [number, number])[][] {
  return paint.strokes.map((stroke) => stroke.points);
}

/** 一笔的折线边（渲染时按 wire 链画，不闭合）。 */
export function strokeWiresOf(count: number): readonly (readonly [number, number])[] {
  return Array.from({ length: Math.max(count - 1, 0) }, (_, i) => [i, i + 1] as const);
}

/**
 * 往一块已有部件上追加笔迹（draw `finishPaint` 的两条分支）：
 * - 手绘实例：合并后重算包围盒，整件笔迹重新落到新盒原点；
 * - 几何实例：笔迹挂在 `paint.strokes`，几何盒不动（draw 也不为笔迹撑盒）。
 *
 * `extra` 用**部件所在坐标系**（与 `part.box` 同一套：原型 / 骨局部）。手绘实例内部笔迹
 * 是盒局部坐标，所以要减盒原点；几何实例的点本来就写在同一套坐标里，不需要换算。
 */
export function appendStrokes(part: Part, extra: readonly Stroke[]): Part {
  if (extra.length === 0) return part;
  const paint = part.paint;
  if (paint.type === 'paint') {
    const local = shiftStrokes(extra, -part.box.x, -part.box.y);
    const merged = [...paint.strokes, ...local];
    return makeStrokePart(part.id, merged, { name: part.name, layer: part.layer, bone: part.bone });
  }
  if (paint.type === 'shape') {
    return { ...part, paint: { ...paint, strokes: [...(paint.strokes ?? []), ...extra] } };
  }
  throw new Error(`部件 "${part.id}" 是 ${paint.type} 画法：不能挂手绘笔迹`);
}
