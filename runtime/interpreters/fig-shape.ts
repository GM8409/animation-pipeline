// B8j · 几何实例的点集 / 面 / 平滑：几何的唯一入口
//
// 几何实例的权威是点集（draw 的 `shape.points`）。没有显式点集的简单矩形允许
// `box + radius` 紧凑写法，但渲染前也在这里展开成点——`raster.rect` 不再被 shape 使用，
// 所以画面上只有一条 mesh 路。
//
// 圆角与平滑分开（`shapekit.js:9-13`）：
//   - 圆角：创建/编辑期把圆角点写进点集；`radius` 是紧凑写法的输入，展开一次。
//   - 平滑：`tension` 只在渲染时把折线画圆，产出的是这一帧的点，不回写 proto。
import type { Part } from '../../contract/schema/fig.ts';
import { triangulateFacesWithInterior } from './fig-triangulate.ts';
import { triangulateFaces } from './fig-texture.ts';
import { boundaryLoopsOf, isMeshShape, ringGroupsOf } from './fig-mesh.ts';
import { filletCorner } from './fig-fillet-corner.ts';

export type MeshPoint = [number, number];
export type MeshFace = { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] };
export interface ShapeMesh {
  readonly points: readonly MeshPoint[];
  readonly faces: readonly MeshFace[];
  readonly wires: readonly (readonly [number, number])[];
  /** runtime 派生三角网（真三角面 / 平滑边界重新三角化）；纹理变形直接吃这份。 */
  readonly tris?: readonly (readonly [number, number, number])[];
}

/**
 * 部件的几何点集：几何实例走点集（显式或由 box+radius 展开），其余画法用 box 四角。
 * `measure` / 选中框必须和渲染吃同一份点——分开算就会"画在这里、框在那里"。
 */
export function shapePointsOf(part: Part): readonly MeshPoint[] {
  if (part.paint.type !== 'shape') return boxCorners(part.box);
  if (part.paint.path !== undefined) return boxCorners(part.box);
  return shapeMeshOf(part)?.points ?? boxCorners(part.box);
}

/** 面/线 + 点集；不是几何实例（text/media/path）返回 null。 */
export function shapeMeshOf(part: Part): ShapeMesh | null {
  return runtimeShapeOf(part)?.mesh ?? null;
}

/**
 * 渲染 / 蒙皮用的几何：
 *   · 多面网格 + 无平滑 → 直接用编辑原始点 + 真实面表（真三角面直接派生 tris）；
 *   · 多面网格 + tension>0 → 只平滑整个形状的外边界 / 洞边，内部顶点保持不动，
 *     再在平滑后的边界上重新派生合法三角网（不改写编辑几何）；
 *   · 单面几何 → 保持原来的 canonical 平滑网格（面外环 + 洞环），纹理退回耳切。
 */
export function runtimeShapeOf(part: Part): RuntimeShape | null {
  if (runtimeCache.has(part)) return runtimeCache.get(part) ?? null;
  const raw = shapeMeshRawOf(part);
  if (raw === null) {
    runtimeCache.set(part, null);
    return null;
  }
  const paint = part.paint;
  const tension = paint.type === 'shape' ? (paint.tension ?? 0) : 0;
  const meshShape = isMeshShape(raw.faces);
  if (meshShape && tension <= 0) {
    const tris = triangulateFaces(raw.points, raw.faces);
    const mesh: ShapeMesh = tris.length > 0
      ? { points: raw.points, faces: raw.faces, wires: raw.wires, tris }
      : { points: raw.points, faces: raw.faces, wires: raw.wires };
    const result: RuntimeShape = { raw: true, mesh };
    runtimeCache.set(part, result);
    return result;
  }
  const canonical = canonicalShapeMesh(raw, tension);
  let tris: readonly (readonly [number, number, number])[] | undefined;
  if (meshShape) {
    const interior: number[] = [];
    for (let index = canonical.boundary; index < canonical.points.length; index += 1) interior.push(index);
    const built = triangulateFacesWithInterior(canonical.points, canonical.faces, interior);
    if (built.length > 0) tris = built;
  }
  const mesh: ShapeMesh = tris === undefined
    ? { points: canonical.points, faces: canonical.faces, wires: canonical.wires }
    : { points: canonical.points, faces: canonical.faces, wires: canonical.wires, tris };
  const result: RuntimeShape = { raw: false, canonical, mesh };
  runtimeCache.set(part, result);
  return result;
}

export interface RuntimeShape {
  /** 本次渲染/蒙皮实际吃到的点、面、线，以及派生三角网（若有）。 */
  readonly mesh: ShapeMesh;
  /** 走平滑规范网格时保留 canonical 来源信息，供蒙皮按 sources 查权重。 */
  readonly canonical?: CanonicalMesh;
  /** true = 点是编辑原始点顺序（与 paint.points 同长），权重直接按索引取。 */
  readonly raw: boolean;
}

const runtimeCache = new WeakMap<Part, RuntimeShape | null>();

/**
 * 未平滑的点集 / 面 / 线。蒙皮必须在平滑之前做：先按原始点索引取权重，
 * 再把变形后的点交给 `smoothMesh`；否则平滑出来的新点没有权重可查。
 */
export function shapeMeshRawOf(part: Part): ShapeMesh | null {
  const paint = part.paint;
  if (paint.type !== 'shape' || paint.path !== undefined) return null;
  const points = paint.points === undefined ? rectPoints(part.box, paint.radius ?? 0) : paint.points.map(([x, y]): MeshPoint => [x, y]);
  if (points.length < 3) return null;
  const wires = (paint.wires ?? []).map(([a, b]): [number, number] => [a, b]);
  const rawFaces: MeshFace[] =
    paint.faces !== undefined
      ? paint.faces.map((face) => ({ loop: [...face.loop], holes: (face.holes ?? []).map((hole) => [...hole]) }))
      : wires.length > 0
        ? []
        : [{ loop: points.map((_, index) => index) }];
  return { points, faces: rawFaces, wires };
}

/** 只做渲染期平滑，不回写点集；蒙皮后的点集也走这一份。 */
export function smoothShapeMesh(mesh: ShapeMesh, tension: number): ShapeMesh {
  return canonicalShapeMesh(mesh, tension);
}

export interface MeshSource {
  /** 规范化顶点在原始轮廓环上的最近线段：a→b、参数 t∈[0,1]。 */
  readonly a: number;
  readonly b: number;
  readonly t: number;
}

export interface CanonicalMesh extends ShapeMesh {
  /** 平滑后边界顶点数；之后追加的是不属于任何面环的额外点（显式三角网内部点 / 孤立点）。 */
  readonly boundary: number;
  /** 与 points 等长：每个规范化顶点对应的原始环来源（用于把轮廓权重连续地搬到平滑边界）。 */
  readonly sources: readonly MeshSource[];
}

/**
 * 规范化渲染网格：
 *   · 单面几何：按 faces 顺序逐环展开（tension>0 逐环 fillet），面外环 + 洞环；
 *   · 多面网格：只提取整个形状的外边框 / 洞边环做 fillet，内部顶点只追加、不动坐标。
 * 不属于任何边界环的点统一追加到末尾；runtimeShapeOf 会在平滑后的边界上
 * 用固定内部点重新派生合法三角网，不改写编辑几何。
 */
export function canonicalShapeMesh(mesh: ShapeMesh, tension: number): CanonicalMesh {
  const pct = tension > 0 ? Math.min(50, (tension / 1.6) * 50) : 0;
  if (isMeshShape(mesh.faces)) return canonicalBoundaryShapeMesh(mesh, pct);
  const used = new Set<number>();
  for (const face of mesh.faces) {
    for (const index of face.loop) used.add(index);
    for (const hole of face.holes ?? []) for (const index of hole) used.add(index);
  }
  const shared = pct > 0 ? sharedIndices(mesh.faces) : new Set<number>();
  const points: MeshPoint[] = [];
  const sources: MeshSource[] = [];
  const faces: MeshFace[] = [];
  const mapped = new Map<number, number>();
  for (const face of mesh.faces) {
    const loop = ringPoints(mesh.points, face.loop, shared, pct);
    const holes = (face.holes ?? []).map((hole) => ringPoints(mesh.points, hole, shared, pct));
    const start = points.length;
    points.push(...loop.points);
    pushRingSources(mesh.points, face.loop, loop.points, sources);
    const loopIndices = loop.points.map((_, i) => start + i);
    mapRing(mesh.points, face.loop, loop.points, start, mapped);
    const holesIndices = holes.map((hole, i) => {
      const base = points.length;
      points.push(...hole.points);
      pushRingSources(mesh.points, (face.holes ?? [])[i] ?? [], hole.points, sources);
      return hole.points.map((_, j) => base + j);
    });
    (face.holes ?? []).forEach((raw, i) => {
      const hole = holes[i]!;
      const base = loopIndices.length === 0 ? start : start + loop.points.length + sumBefore(holes, i);
      mapRing(mesh.points, raw, hole.points, base, mapped);
    });
    faces.push(holesIndices.length > 0 ? { loop: loopIndices, holes: holesIndices } : { loop: loopIndices });
  }
  const boundary = points.length;
  for (let rawIndex = 0; rawIndex < mesh.points.length; rawIndex += 1) {
    if (used.has(rawIndex)) continue;
    mapped.set(rawIndex, points.length);
    points.push([mesh.points[rawIndex]![0], mesh.points[rawIndex]![1]]);
    sources.push({ a: rawIndex, b: rawIndex, t: 0 });
  }
  const wires = mesh.wires.map(([a, b]): [number, number] => [mapped.get(a) ?? a, mapped.get(b) ?? b]);
  return { points, faces, wires, boundary, sources };
}

/**
 * 多面网格的规范化：边界边（只被一个面使用的边）拼成环 → 每个环做 fillet（只平滑外边框 / 洞边）。
 * 共享内部边和被面共享的顶点不参与平滑；洞环按包含关系挂回所属外环，
 * 产出的 faces 是给三角化 / Canvas 填充用的「外环 + 洞」宏面，不是编辑几何。
 */
function canonicalBoundaryShapeMesh(mesh: ShapeMesh, pct: number): CanonicalMesh {
  const loops = boundaryLoopsOf(mesh.faces);
  const groups = ringGroupsOf(loops, mesh.points);
  const points: MeshPoint[] = [];
  const sources: MeshSource[] = [];
  const generatedLoops: MeshPoint[][] = [];
  const loopIndices: number[][] = [];
  const loopStarts: number[] = [];
  for (const ring of loops) {
    const generated = ringPoints(mesh.points, ring, new Set<number>(), pct).points;
    const start = points.length;
    loopStarts.push(start);
    generatedLoops.push(generated);
    loopIndices.push(generated.map((_, index) => start + index));
    points.push(...generated);
    pushRingSources(mesh.points, ring, generated, sources);
  }
  const boundary = points.length;
  const mapped = new Map<number, number>();
  loops.forEach((ring, index) => {
    mapRing(mesh.points, ring, generatedLoops[index]!, loopStarts[index]!, mapped);
  });
  const boundarySet = new Set<number>();
  for (const ring of loops) for (const index of ring) boundarySet.add(index);
  const needed = new Set<number>();
  for (const face of mesh.faces) {
    for (const index of face.loop) needed.add(index);
    for (const hole of face.holes ?? []) for (const index of hole) needed.add(index);
  }
  for (const [a, b] of mesh.wires) {
    needed.add(a);
    needed.add(b);
  }
  for (let rawIndex = 0; rawIndex < mesh.points.length; rawIndex += 1) {
    if (boundarySet.has(rawIndex) || !needed.has(rawIndex)) continue;
    mapped.set(rawIndex, points.length);
    const point = mesh.points[rawIndex]!;
    points.push([point[0], point[1]]);
    sources.push({ a: rawIndex, b: rawIndex, t: 0 });
  }
  const faces: MeshFace[] = groups.map(({ outer, holes }) => {
    const loop = loopIndices[outer]!;
    if (holes.length === 0) return { loop };
    return { loop, holes: holes.map((hole) => loopIndices[hole]!) };
  });
  const wires = mesh.wires.map(([a, b]): [number, number] => [mapped.get(a) ?? a, mapped.get(b) ?? b]);
  return { points, faces, wires, boundary, sources };
}

/** 每个平滑边界点 → 原始环上最近线段（a,b,t）；tension=0 时直接落在原顶点上。 */
function pushRingSources(
  source: readonly MeshPoint[],
  rawIndices: readonly number[],
  generated: readonly MeshPoint[],
  out: MeshSource[],
): void {
  const n = rawIndices.length;
  for (const p of generated) {
    let best: MeshSource = { a: rawIndices[0] ?? 0, b: rawIndices[0] ?? 0, t: 0 };
    let bestDist = Infinity;
    for (let i = 0; i < n; i += 1) {
      const a = rawIndices[i]!;
      const b = rawIndices[(i + 1) % n]!;
      const pa = source[a]; const pb = source[b];
      if (pa === undefined || pb === undefined) continue;
      const dx = pb[0] - pa[0]; const dy = pb[1] - pa[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - pa[0]) * dx + (p[1] - pa[1]) * dy) / len2));
      const qx = pa[0] + dx * t; const qy = pa[1] + dy * t;
      const d = (p[0] - qx) ** 2 + (p[1] - qy) ** 2;
      if (d < bestDist) { bestDist = d; best = { a, b, t }; }
    }
    out.push(best);
  }
}

function sumBefore(holes: readonly { readonly points: readonly MeshPoint[] }[], index: number): number {
  let n = 0;
  for (let i = 0; i < index; i += 1) n += holes[i]!.points.length;
  return n;
}

function ringPoints(
  points: readonly MeshPoint[],
  indices: readonly number[],
  shared: ReadonlySet<number>,
  pct: number,
): { points: MeshPoint[] } {
  if (pct <= 0) {
    return { points: indices.map((index) => [points[index]?.[0] ?? 0, points[index]?.[1] ?? 0]) };
  }
  return smoothRing(points, indices, shared, pct);
}

/** 把原始索引映射到本环生成点里最近的一个（wire 端点用；同一原始点只记第一次映射）。 */
function mapRing(
  source: readonly MeshPoint[],
  rawIndices: readonly number[],
  generated: readonly MeshPoint[],
  start: number,
  mapped: Map<number, number>,
): void {
  for (const rawIndex of rawIndices) {
    if (mapped.has(rawIndex)) continue;
    const origin = source[rawIndex];
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < generated.length; i += 1) {
      const point = generated[i]!;
      const d = origin === undefined ? 0 : (point[0] - origin[0]) ** 2 + (point[1] - origin[1]) ** 2;
      if (d < bestDist) { bestDist = d; best = i; }
    }
    mapped.set(rawIndex, start + best);
  }
}

/** 点集的局部包围盒（不取整；`assertFig` 用它校验 `box` 是派生值）。 */
export function meshBoxOf(points: readonly MeshPoint[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function boxCorners(box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }): MeshPoint[] {
  return [
    [box.x, box.y],
    [box.x + box.w, box.y],
    [box.x + box.w, box.y + box.h],
    [box.x, box.y + box.h],
  ];
}

/** 紧凑写法：矩形四角，`radius` > 0 时按 draw 的 fillet 展开成圆角点集。 */
function rectPoints(box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }, radius: number): MeshPoint[] {
  const rect = boxCorners(box);
  if (!(radius > 0) || box.w <= 0 || box.h <= 0) return rect;
  const pct = Math.min(50, (radius / Math.min(box.w, box.h)) * 100);
  return fillet(rect, true, pct, 6);
}

function smoothRing(
  points: readonly MeshPoint[],
  indices: readonly number[],
  shared: ReadonlySet<number>,
  pct: number,
): { points: MeshPoint[] } {
  const ring = indices.map((index) => points[index]).filter((point): point is MeshPoint => point !== undefined);
  const skip = indices.map((index, i) => (shared.has(index) ? i : -1)).filter((i) => i >= 0);
  return { points: fillet(ring, true, pct, 8, skip) };
}

function sharedIndices(faces: readonly MeshFace[]): Set<number> {
  const count = new Map<number, number>();
  const add = (indices: readonly number[]): void => {
    for (const index of indices) count.set(index, (count.get(index) ?? 0) + 1);
  };
  for (const face of faces) {
    add(face.loop);
    for (const hole of face.holes ?? []) add(hole);
  }
  return new Set([...count].filter(([, n]) => n > 1).map(([index]) => index));
}

/**
 * 圆角/平滑共用的折线圆润算法（逐角复用 draw `fillet.js` 的 `filletCorner`，
 * 与编辑期几何圆角同口径：θ≈180° 的平角点也退化成分割线段插点，不能直接丢掉）。
 * `pct` 是"沿较短邻边内收的百分比" 0–50；`skip` 是要保留尖角的环内位置。
 */
function fillet(pts: readonly MeshPoint[], closed: boolean, pct: number, segs: number, skip: readonly number[] = []): MeshPoint[] {
  const clean = cleanPoints(pts);
  if (closed && clean.length > 2 && dist(clean[0]!, clean[clean.length - 1]!) < 1e-7) clean.pop();
  const n = clean.length;
  const k = Math.min(Math.max(pct, 0) / 100, 0.5);
  if (k <= 0 || n < 3) return clean.map(([x, y]) => [x, y]);
  const segN = Math.min(Math.max(Math.round(segs), 0), 32);
  const skipSet = new Set(skip);
  const out: MeshPoint[] = [];
  const first = closed ? 0 : 1;
  const last = closed ? n - 1 : n - 2;
  if (!closed) out.push([clean[0]![0], clean[0]![1]]);
  for (let i = first; i <= last; i += 1) {
    const prev = clean[(i - 1 + n) % n]!;
    const cur = clean[i]!;
    const next = clean[(i + 1) % n]!;
    if (skipSet.has(i)) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    const arc = filletCorner(prev, cur, next, pct, segN);
    if (arc === null) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    for (const point of arc) out.push([point[0], point[1]]);
  }
  if (!closed) out.push([clean[n - 1]![0], clean[n - 1]![1]]);
  const fin: MeshPoint[] = [];
  for (const point of out) {
    if (fin.length === 0 || dist(fin[fin.length - 1]!, point) >= 1e-7) fin.push(point);
  }
  if (closed && fin.length > 2 && dist(fin[0]!, fin[fin.length - 1]!) < 1e-7) fin.pop();
  return fin;
}

function cleanPoints(points: readonly MeshPoint[]): MeshPoint[] {
  const out: MeshPoint[] = [];
  for (const point of points) {
    if (out.length === 0 || dist(out[out.length - 1]!, point) > 1e-9) out.push([point[0], point[1]]);
  }
  return out;
}

function dist(a: MeshPoint, b: MeshPoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
