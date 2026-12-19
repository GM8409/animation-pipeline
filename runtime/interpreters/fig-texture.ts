// 静息表面纹理（参考图提取位图 + 手绘笔迹）随蒙皮三角网变形。
//
// 两条纯函数：
// 1. `triangulateFaces` 把面环（可带洞）三角化，供 Canvas2D 逐三角形做仿射贴图；
// 2. `textureSpecOf` 汇总一件 geometry 的纹理来源与静息包围盒，交给 `Raster.texturedMesh`。
import type { Box, Raster, TexturePaintSpec } from '../../contract/types.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';

export type ShapeTextureOf = NonNullable<Extract<Part['paint'], { type: 'shape' }>['texture']>;
type Point = readonly [number, number];
type RingEntry = { readonly i: number; readonly p: Point };
type Face = { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] };

const EPS = 1e-7;

/** `texture.rect` 跟着部件盒一起平移 / 伸缩：位图贴图始终铺满同一件几何的静息范围。 */
export function remapTextureRect(tex: ShapeTextureOf | undefined, from: Box, to: Box): ShapeTextureOf | undefined {
  if (tex === undefined) return undefined;
  const sx = from.w === 0 ? 1 : to.w / from.w;
  const sy = from.h === 0 ? 1 : to.h / from.h;
  return {
    src: tex.src,
    rect: {
      x: to.x + (tex.rect.x - from.x) * sx,
      y: to.y + (tex.rect.y - from.y) * sy,
      w: tex.rect.w * sx,
      h: tex.rect.h * sy,
    },
  };
}

const cross = (a: Point, b: Point, c: Point): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const signedArea2 = (ring: readonly RingEntry[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!.p;
    const b = ring[(i + 1) % ring.length]!.p;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum;
};

const samePoint = (a: Point, b: Point): boolean => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;

const entriesOf = (points: readonly Point[], ring: readonly number[]): RingEntry[] =>
  ring.map((i) => ({ i, p: points[i] ?? [0, 0] }));

/** 把洞环按可见桥接进外环（与 earcut 的 bridge 同思路）；桥接失败就跳过这个洞。 */
function bridgeHoles(points: readonly Point[], outer: RingEntry[], holes: readonly RingEntry[][]): RingEntry[] {
  let ring = outer.slice();
  // 右端的洞先接：从右往左，桥接点附近的可见性更稳定。
  const ordered = holes
    .map((hole) => {
      let best = 0;
      for (let i = 1; i < hole.length; i++) if (hole[i]!.p[0] > hole[best]!.p[0]) best = i;
      return { hole, maxX: hole[best]!.p[0], at: best };
    })
    .sort((a, b) => b.maxX - a.maxX);

  for (const { hole, at } of ordered) {
    const holeRing = hole.slice();
    const m = holeRing[at]!;
    let bestV = -1;
    let bestD = Infinity;
    for (let v = 0; v < ring.length; v++) {
      const rv = ring[v]!;
      const d = (rv.p[0] - m.p[0]) ** 2 + (rv.p[1] - m.p[1]) ** 2;
      if (d < EPS) continue;
      if (d >= bestD) continue;
      if (!segmentHitsRing(m.p, rv.p, ring, v)) {
        bestD = d;
        bestV = v;
      }
    }
    if (bestV < 0) {
      // 极端退化：退回最右外环点，保证还能留下一个可闭合的弱简单环。
      let maxX = -Infinity;
      for (let v = 0; v < ring.length; v++) if (ring[v]!.p[0] > maxX) { maxX = ring[v]!.p[0]; bestV = v; }
    }
    const anchor = ring[bestV]!;
    const seq: RingEntry[] = [];
    for (let k = 0; k < holeRing.length; k++) seq.push(holeRing[(at + k) % holeRing.length]!);
    ring = [
      ...ring.slice(0, bestV + 1),
      ...seq,
      m,
      anchor,
      ...ring.slice(bestV + 1),
    ];
  }
  return ring;
}

/** 线段 a→b 是否与环上的边发生真交叉（跳过与端点 b 相连的边和退化的同点边）。 */
function segmentHitsRing(a: Point, b: Point, ring: readonly RingEntry[], bIndex: number): boolean {
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    if (i === bIndex || j === bIndex) continue;
    const c = ring[i]!.p;
    const d = ring[j]!.p;
    if (samePoint(c, d) || samePoint(c, a) || samePoint(d, a)) continue;
    if (properCross(a, b, c, d)) return true;
  }
  return false;
}

function properCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

function pointInTri(p: Point, a: Point, b: Point, c: Point): boolean {
  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);
  const hasNeg = d1 < -EPS || d2 < -EPS || d3 < -EPS;
  const hasPos = d1 > EPS || d2 > EPS || d3 > EPS;
  return !(hasNeg && hasPos);
}

/** 耳切：外环与桥接后的弱简单环都是正向（面积 > 0）；桥接重复点会在退化耳处被跳过 / 清理。 */
function earClip(ring: readonly RingEntry[]): [number, number, number][] {
  const list = ring.slice();
  const out: [number, number, number][] = [];
  let guard = list.length * list.length + 64;
  while (list.length > 3 && guard-- > 0) {
    const n = list.length;
    let clipped = false;
    for (let i = 0; i < n; i++) {
      const a = list[(i - 1 + n) % n]!;
      const b = list[i]!;
      const c = list[(i + 1) % n]!;
      if (cross(a.p, b.p, c.p) <= EPS) continue;
      let blocked = false;
      for (let j = 0; j < n; j++) {
        if (j === i || j === (i - 1 + n) % n || j === (i + 1) % n) continue;
        const q = list[j]!.p;
        if (samePoint(q, a.p) || samePoint(q, b.p) || samePoint(q, c.p)) continue;
        if (pointInTri(q, a.p, b.p, c.p)) { blocked = true; break; }
      }
      if (blocked) continue;
      out.push([a.i, b.i, c.i]);
      list.splice(i, 1);
      clipped = true;
      break;
    }
    if (clipped) continue;
    // 只剩重复点 / 共线退化时收掉一个重复点再继续。
    let removed = false;
    for (let i = 0; i < n; i++) {
      const a = list[(i - 1 + n) % n]!;
      const b = list[i]!;
      if (samePoint(a.p, b.p)) { list.splice(i, 1); removed = true; break; }
    }
    if (!removed) break;
  }
  if (list.length === 3 && Math.abs(signedArea2(list)) > EPS) {
    out.push([list[0]!.i, list[1]!.i, list[2]!.i]);
  }
  return out;
}

/** 把一组面（环 + 洞）转成顶点索引三角形；三角化不了的面跳过（该面退回只有填色）。 */
export function triangulateFaces(
  points: readonly Point[],
  faces: readonly Face[] | undefined,
): [number, number, number][] {
  if (faces === undefined) return [];
  const out: [number, number, number][] = [];
  for (const face of faces) {
    let outer = entriesOf(points, face.loop);
    if (outer.length < 3) continue;
    if (signedArea2(outer) < 0) outer = outer.reverse();
    if (signedArea2(outer) < EPS) continue;
    const holes = (face.holes ?? [])
      .map((loop) => {
        const ring = entriesOf(points, loop);
        return signedArea2(ring) > 0 ? ring.reverse() : ring;
      })
      .filter((ring) => ring.length >= 3 && Math.abs(signedArea2(ring)) > EPS);
    const ring = holes.length > 0 ? bridgeHoles(points, outer, holes) : outer;
    out.push(...earClip(ring));
  }
  return out;
}

/** 把区域盒并进一个累计包围盒。 */
function grow(box: { x0: number; y0: number; x1: number; y1: number } | null, rect: Box): { x0: number; y0: number; x1: number; y1: number } {
  if (box === null) return { x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h };
  box.x0 = Math.min(box.x0, rect.x);
  box.y0 = Math.min(box.y0, rect.y);
  box.x1 = Math.max(box.x1, rect.x + rect.w);
  box.y1 = Math.max(box.y1, rect.y + rect.h);
  return box;
}

/**
 * 静息纹理规格：位图按 `texture.rect` 铺，手绘按数组顺序叠在上面；包围盒至少盖住
 * 位图矩形与所有颜料笔迹（笔宽的一半也算进去），擦除笔只影响手绘层不改变底图。
 */
export function textureSpecOf(part: Part, opts?: { readonly includeStrokes?: boolean }): TexturePaintSpec | null {
  if (part.paint.type !== 'shape') return null;
  const paint = part.paint;
  const tex = paint.texture;
  const includeStrokes = opts?.includeStrokes !== false;
  const strokes = includeStrokes ? paint.strokes : undefined;
  const paintStrokes = (strokes ?? []).filter((stroke) => stroke.erase !== true);
  if (tex === undefined && paintStrokes.length === 0) return null;
  let bounds: { x0: number; y0: number; x1: number; y1: number } | null = null;
  if (tex !== undefined) bounds = grow(bounds, tex.rect);
  for (const stroke of paintStrokes) {
    let sx0 = Infinity; let sy0 = Infinity; let sx1 = -Infinity; let sy1 = -Infinity;
    for (const [x, y] of stroke.points) {
      sx0 = Math.min(sx0, x); sx1 = Math.max(sx1, x);
      sy0 = Math.min(sy0, y); sy1 = Math.max(sy1, y);
    }
    const pad = stroke.width / 2;
    bounds = grow(bounds, { x: sx0 - pad, y: sy0 - pad, w: sx1 - sx0 + pad * 2, h: sy1 - sy0 + pad * 2 });
  }
  if (bounds === null) return null;
  // 只留一点点抗锯齿边（相对包围盒 0.5%）：以前写死 pad=1 在「1 单位≈整张画布」的素材里
  // 会把包围盒撑大几倍，贴图分辨率被摊薄到 1–2 像素。
  const span = Math.max(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  const pad = Math.max(1e-6, span * 0.005);
  const box = {
    x: bounds.x0 - pad,
    y: bounds.y0 - pad,
    w: Math.max(1, bounds.x1 - bounds.x0 + pad * 2),
    h: Math.max(1, bounds.y1 - bounds.y0 + pad * 2),
  };
  return {
    ...(tex === undefined ? {} : { src: tex.src, rect: tex.rect }),
    ...(strokes !== undefined && strokes.length > 0 ? { strokes } : {}),
    bounds: box,
  };
}

/**
 * 把一件几何的静息纹理（位图 + 手绘）画到 `destPoints` 对应的三角网上。
 * 返回 false = 这层没有可画的纹理或没有可三角化的面（调用方保留填色兜底）。
 */
export function paintTexturedMesh(
  raster: Raster,
  part: Part,
  restPoints: readonly Point[],
  destPoints: readonly Point[],
  faces: readonly Face[] | undefined,
  opts?: { readonly includeStrokes?: boolean },
  triangles?: readonly (readonly [number, number, number])[],
): boolean {
  const spec = textureSpecOf(part, opts);
  if (spec === null) return false;
  const tris = triangles ?? triangulateFaces(restPoints, faces);
  if (tris.length === 0) return false;
  if (raster.texturedMesh === undefined) {
    throw new Error('当前 Raster 未实现 texturedMesh：无法渲染静息纹理 / 蒙皮手绘');
  }
  raster.texturedMesh(restPoints, destPoints, tris, spec);
  return true;
}