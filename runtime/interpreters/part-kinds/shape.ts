// shape 画法在运行时注册表里的处理项（绘制 / 色板 / 笔迹 / 盒 / 旋转 / 缩放 / 样式）。
import { meshBoxOf, shapeMeshOf } from '../fig-shape.ts';
import { paintTexturedMesh, remapTextureRect } from '../fig-texture.ts';
import { fitStrokes, hasPaintedStroke, pruneLeadingMasks } from '../fig-stroke-ops.ts';
import { translatePathD } from '../fig-path.ts';
import { paintStrokeOps } from './stroke-render.ts';
import round4, { round6 } from '../../round.ts';
import type { PartKindDef, PartOf, PartStyleEdit, PaintOf, RuntimeAbilities } from './types.ts';

type ShapePart = PartOf<'shape'>;
type ShapePaint = PaintOf<'shape'>;

function isPath(part: ShapePart): boolean {
  return part.paint.path !== undefined;
}

function abilities(part: ShapePart, base: RuntimeAbilities): RuntimeAbilities {
  if (isPath(part)) {
    // path 没有可编辑点集 / 盒面：几何、网格、权重、纹理与几何变换都关闭，只保留笔迹 / 样式 / 色板。
    return { ...base, geometry: false, mesh: false, weights: false, texture: false, rebox: false, rotate: false, scale: false };
  }
  const editable = part.paint.points !== undefined;
  return { ...base, geometry: editable, weights: editable };
}

function draw(part: ShapePart, raster: Parameters<PartKindDef<'shape'>['draw']>[1], label: string | undefined): void {
  void label;
  const paint = part.paint;
  if (paint.path === undefined) {
    const mesh = shapeMeshOf(part);
    if (mesh !== null) {
      if (paint.texture === undefined) {
        raster.mesh(mesh.points, mesh.faces, mesh.wires, {
          fill: paint.fill ?? '#000000',
          stroke: paint.stroke,
          lineWidthPx: paint.lineWidth ?? 1,
        });
      } else {
        raster.mesh(mesh.points, mesh.faces, mesh.wires, { fill: paint.fill ?? '#000000' });
        paintTexturedMesh(raster, part, mesh.points, mesh.points, mesh.faces, { includeStrokes: false }, mesh.tris);
        raster.mesh(mesh.points, mesh.faces, mesh.wires, {
          fill: 'transparent',
          stroke: paint.stroke,
          lineWidthPx: paint.lineWidth ?? 1,
        });
      }
    }
  } else {
    raster.path(paint.path, { fill: paint.fill, stroke: paint.stroke, lineWidthPx: paint.lineWidth ?? 1 });
  }
  paintStrokeOps(raster, paint.strokes ?? []);
}

function rebox(paint: ShapePaint, oldBox: Parameters<PartKindDef<'shape'>['rebox']>[1], box: Parameters<PartKindDef<'shape'>['rebox']>[2]): ShapePaint {
  if (paint.points !== undefined) {
    const sx = box.w / oldBox.w;
    const sy = box.h / oldBox.h;
    const points = paint.points.map(([px, py]): [number, number] => [box.x + (px - oldBox.x) * sx, box.y + (py - oldBox.y) * sy]);
    const strokes = paint.strokes?.length ? fitStrokes(paint.strokes, oldBox, box) : paint.strokes;
    const texture = remapTextureRect(paint.texture, oldBox, box);
    return { ...paint, points, strokes, ...(texture === undefined ? {} : { texture }) };
  }
  if (paint.strokes?.length || paint.texture !== undefined) {
    const strokes = paint.strokes?.length ? fitStrokes(paint.strokes, oldBox, box) : paint.strokes;
    const texture = remapTextureRect(paint.texture, oldBox, box);
    return { ...paint, strokes, ...(texture === undefined ? {} : { texture }) };
  }
  return paint;
}

function rotate(part: ShapePart, ctx: { readonly dx: number; readonly dy: number }): { readonly box: ShapePart['box']; readonly paint: ShapePaint } | null {
  const paint = part.paint;
  if (paint.path !== undefined) return null;
  const points = paint.points;
  let box = part.box;
  let nextPaint: ShapePaint = paint;
  if (points === undefined) {
    box = { ...part.box, x: round4(part.box.x + ctx.dx), y: round4(part.box.y + ctx.dy) };
  } else {
    const moved = points.map(([x, y]): [number, number] => [round4(x + ctx.dx), round4(y + ctx.dy)]);
    const bounded = meshBoxOf(moved);
    box = { x: round4(bounded.x), y: round4(bounded.y), w: round4(bounded.w), h: round4(bounded.h) };
    nextPaint = { ...paint, points: moved };
  }
  if (paint.texture !== undefined) {
    const texture = remapTextureRect(paint.texture, part.box, box)!;
    nextPaint = { ...nextPaint, texture };
  }
  return { box, paint: nextPaint };
}

function scale(part: ShapePart, ctx: { readonly factor: number; readonly origin: readonly [number, number] }): { readonly box: ShapePart['box']; readonly paint: ShapePaint } | null {
  const paint = part.paint;
  if (paint.path !== undefined) return null;
  const [ox, oy] = ctx.origin;
  const at = (x: number, y: number): [number, number] => [round4(ox + (x - ox) * ctx.factor), round4(oy + (y - oy) * ctx.factor)];
  let box = part.box;
  let nextPaint: ShapePaint = paint;
  if (paint.points === undefined) {
    const [x, y] = at(part.box.x, part.box.y);
    box = { x, y, w: round4(part.box.w * ctx.factor), h: round4(part.box.h * ctx.factor) };
  } else {
    const scaled = paint.points.map(([x, y]) => at(x, y));
    const bounded = meshBoxOf(scaled);
    box = { x: round4(bounded.x), y: round4(bounded.y), w: round4(bounded.w), h: round4(bounded.h) };
    nextPaint = { ...paint, points: scaled };
  }
  if (paint.texture !== undefined) {
    const texture = remapTextureRect(paint.texture, part.box, box)!;
    nextPaint = { ...nextPaint, texture };
  }
  return { box, paint: nextPaint };
}

/** 与 `fig-part-style.ts` 同口径的字段校验 + 写回（只改 paint，不写盘）。 */
function style(paint: ShapePaint, edit: PartStyleEdit, partId: string): ShapePaint {
  const next: ShapePaint = { ...paint };
  const color = (key: 'fill' | 'stroke', value: string | null | undefined): void => {
    if (value === undefined) return;
    if (value === null) {
      delete next[key];
      return;
    }
    if (value.trim() === '') throw new Error(`${key} 不能为空串；清空请传 null`);
    next[key] = value;
  };
  color('fill', edit.fill);
  color('stroke', edit.stroke);
  if (edit.lineWidth !== undefined) {
    if (edit.lineWidth === null) delete next.lineWidth;
    else if (!Number.isFinite(edit.lineWidth) || edit.lineWidth < 0) throw new Error(`线宽必须有限非负，收到 ${edit.lineWidth}`);
    else next.lineWidth = edit.lineWidth;
  }
  if (edit.tension !== undefined) {
    if (edit.tension === null) delete next.tension;
    else if (!Number.isFinite(edit.tension) || edit.tension < 0 || edit.tension > 1.6) {
      throw new Error(`平滑强度必须在 0–1.6，收到 ${edit.tension}`);
    } else next.tension = edit.tension;
  }
  if (edit.texture !== undefined) {
    if (edit.texture === null) delete next.texture;
    else {
      if (edit.texture.rect.w <= 0 || edit.texture.rect.h <= 0) throw new Error('纹理贴图矩形宽高必须为正');
      next.texture = edit.texture;
    }
  }
  if (next.tension !== undefined && next.points === undefined) throw new Error(`部件 "${partId}" 没有显式点集：平滑只对点集成立`);
  return next;
}

export const shapeKind: PartKindDef<'shape'> = {
  abilities,
  draw,
  palette: {
    hasToken: (paint, isToken) => isToken(paint.fill) || isToken(paint.stroke) || (paint.strokes ?? []).some((stroke) => isToken(stroke.color)),
    resolve: (paint, color) => {
      const next = { ...paint, fill: color(paint.fill), stroke: color(paint.stroke) };
      return paint.strokes === undefined
        ? next
        : { ...next, strokes: paint.strokes.map((stroke) => ({ ...stroke, color: color(stroke.color) ?? stroke.color })) };
    },
  },
  strokes: {
    read: (part) => part.paint.strokes ?? [],
    append: (part, extra) => (extra.length === 0 ? part : { ...part, paint: { ...part.paint, strokes: [...pruneLeadingMasks(part.paint.strokes ?? []), ...extra] } }),
    erase: (part, remaining) => {
      if (!hasPaintedStroke(remaining)) {
        const { strokes: _drop, ...rest } = part.paint;
        return { ...part, paint: rest };
      }
      return { ...part, paint: { ...part.paint, strokes: [...remaining] } };
    },
  },
  rebox,
  rotate,
  scale,
  style,
  points: (part) => (part.paint.path === undefined ? part.paint.points : undefined),
  texture: (part) => (part.paint.path === undefined ? part.paint.texture : undefined),
  bake: (part, dx, dy) => {
    const paint = part.paint;
    const shift = ([x, y]: readonly [number, number]): [number, number] => [round6(x + dx), round6(y + dy)];
    const strokes = paint.strokes?.map((stroke) => ({ ...stroke, points: stroke.points.map(shift) }));
    const movedBox = { ...part.box, x: round6(part.box.x + dx), y: round6(part.box.y + dy) };
    if (paint.path !== undefined) {
      return {
        box: movedBox,
        paint: { ...paint, ...(strokes === undefined ? {} : { strokes }), path: translatePathD(paint.path, dx, dy) },
      };
    }
    if (paint.points !== undefined) {
      const points = paint.points.map(shift);
      const box = meshBoxOf(points);
      return {
        box: { x: round6(box.x), y: round6(box.y), w: round6(box.w), h: round6(box.h) },
        paint: { ...paint, points, ...(strokes === undefined ? {} : { strokes }) },
      };
    }
    return { box: movedBox, paint: { ...paint, ...(strokes === undefined ? {} : { strokes }) } };
  },
};