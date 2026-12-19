// paint 画法（手绘实例）在运行时注册表里的处理项。
import { fitStrokes, hasPaintedStroke, makeStrokePart, pruneLeadingMasks, shiftStrokes } from '../fig-stroke-ops.ts';
import { paintStrokeOps } from './stroke-render.ts';
import round4, { round6 } from '../../round.ts';
import type { PartKindDef, PartOf, PaintOf, RuntimeAbilities } from './types.ts';

type PaintPart = PartOf<'paint'>;
type StrokePaint = PaintOf<'paint'>;

function abilities(_part: PaintPart): RuntimeAbilities {
  return {
    geometry: false,
    mesh: false,
    brushEdit: true,
    strokes: true,
    strokeOnly: true,
    weights: false,
    texture: false,
    rebox: true,
    rotate: true,
    scale: false,
    style: false,
    palette: true,
  };
}

function rebox(paint: StrokePaint, oldBox: Parameters<PartKindDef<'paint'>['rebox']>[1], box: Parameters<PartKindDef<'paint'>['rebox']>[2]): StrokePaint {
  // 手绘笔迹是盒局部坐标（原点 0,0），旧/新盒都按 0 起点重映射。
  const from = { x: 0, y: 0, w: oldBox.w, h: oldBox.h };
  const to = { x: 0, y: 0, w: box.w, h: box.h };
  return { ...paint, strokes: fitStrokes(paint.strokes, from, to) };
}

export const paintKind: PartKindDef<'paint'> = {
  abilities,
  draw: (part, raster) => {
    raster.save();
    raster.translate(part.box.x, part.box.y);
    paintStrokeOps(raster, part.paint.strokes);
    raster.restore();
  },
  palette: {
    hasToken: (paint, isToken) => paint.strokes.some((stroke) => isToken(stroke.color)),
    resolve: (paint, color) => ({
      ...paint,
      strokes: paint.strokes.map((stroke) => ({ ...stroke, color: color(stroke.color) ?? stroke.color })),
    }),
  },
  strokes: {
    read: (part) => shiftStrokes(part.paint.strokes, part.box.x, part.box.y),
    append: (part, extra) => {
      if (extra.length === 0) return part;
      const existing = shiftStrokes(pruneLeadingMasks(part.paint.strokes), part.box.x, part.box.y);
      const made = makeStrokePart(part.id, [...existing, ...extra], {
        name: part.name,
        layer: part.layer,
        bone: part.bone,
      });
      return { ...part, ...made, paint: made.paint as StrokePaint };
    },
    erase: (part, remaining) => {
      if (!hasPaintedStroke(remaining)) return null;
      const made = makeStrokePart(part.id, remaining, { name: part.name, layer: part.layer, bone: part.bone });
      return { ...part, ...made, paint: made.paint as StrokePaint };
    },
  },
  rebox,
  rotate: (part, ctx) => ({
    box: { ...part.box, x: round4(part.box.x + ctx.dx), y: round4(part.box.y + ctx.dy) },
    paint: part.paint,
  }),
  scale: null,
  style: null,
  points: null,
  texture: null,
  // 手绘笔迹存盒局部（原点 0,0），盒平移即整体平移，笔迹坐标不动。
  bake: (part, dx, dy) => ({
    box: { ...part.box, x: round6(part.box.x + dx), y: round6(part.box.y + dy) },
    paint: part.paint,
  }),
};