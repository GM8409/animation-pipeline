// 手绘笔迹的底层几何：量盒 / 平移 / 仿射重映射 / 造手绘部件。
// 从 `fig-strokes.ts` 拆出，供 part-kind 注册表里的形状 / 手绘两条处理项引用，
// 避免“注册表 → fig-strokes → 注册表”的循环依赖；对外仍由 `fig-strokes.ts` 原名转发。
import type { Box } from '../../contract/types.ts';
import type { Part } from '../../contract/schema/fig.ts';

type PaintPart = Extract<Part['paint'], { type: 'paint' }>;
export type Stroke = PaintPart['strokes'][number];

/** 擦除笔和颜料笔共用同一份有序数组；擦除笔只挖洞，不参与包围盒 / 部件是否为空。 */
function isEraseStroke(stroke: Stroke): boolean {
  return stroke.erase === true;
}

/** 至少有一条颜料笔（不含擦除掩码）；只判存在，不分配数组。 */
export function hasPaintedStroke(strokes: readonly Stroke[]): boolean {
  for (const stroke of strokes) {
    if (!isEraseStroke(stroke)) return true;
  }
  return false;
}

/** 丢掉排在第一条颜料笔之前的擦除掩码：有序操作语义下它们永远挖不到任何东西（整笔删掉前序颜料后留下的死掩码）。 */
export function pruneLeadingMasks(ops: readonly Stroke[]): readonly Stroke[] {
  let i = 0;
  while (i < ops.length && isEraseStroke(ops[i]!)) i += 1;
  return i === 0 ? ops : ops.slice(i);
}

/** 笔迹包围盒（含半个线宽的出血，否则线会被盒边裁掉半个像素）；擦除掩码不撑大盒。 */
export function strokeBoxOf(strokes: readonly Stroke[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const stroke of strokes) {
    if (isEraseStroke(stroke)) continue;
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

/** 造一块手绘部件：`strokes` 是部件所在的**原型坐标**；返回的 `box` 是它们的包围盒，笔迹折成盒局部（0 起点）。 */
export function makeStrokePart(
  id: string,
  strokes: readonly Stroke[],
  extra: { readonly name?: string; readonly layer?: string; readonly bone?: string } = {},
): Part {
  const live = pruneLeadingMasks(strokes);
  if (!hasPaintedStroke(live)) throw new Error('手绘实例至少要有一笔');
  const box = strokeBoxOf(live);
  const local = shiftStrokes(live, -box.x, -box.y);
  return {
    id,
    box: { x: box.x, y: box.y, w: box.w, h: box.h },
    ...(extra.name === undefined ? {} : { name: extra.name }),
    ...(extra.layer === undefined ? {} : { layer: extra.layer }),
    ...(extra.bone === undefined ? {} : { bone: extra.bone }),
    paint: { type: 'paint', strokes: local },
  };
}