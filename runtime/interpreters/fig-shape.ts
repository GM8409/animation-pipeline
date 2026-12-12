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

export type MeshPoint = [number, number];
export type MeshFace = { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] };
export interface ShapeMesh {
  readonly points: readonly MeshPoint[];
  readonly faces: readonly MeshFace[];
  readonly wires: readonly (readonly [number, number])[];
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
  const raw = shapeMeshRawOf(part);
  if (raw === null) return null;
  const tension = part.paint.type === 'shape' ? (part.paint.tension ?? 0) : 0;
  return tension > 0 ? smoothMesh(raw, tension) : raw;
}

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
  return tension > 0 ? smoothMesh(mesh, tension) : mesh;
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

/** 平滑：每个面按 `tension` 展开成新点集；共享顶点保持尖角（避免相邻面撕缝）。 */
function smoothMesh(mesh: ShapeMesh, tension: number): ShapeMesh {
  const pct = Math.min(50, (tension / 1.6) * 50);
  if (pct <= 0) return mesh;
  const shared = sharedIndices(mesh.faces);
  const points: MeshPoint[] = [];
  const faces: MeshFace[] = [];
  for (const face of mesh.faces) {
    const loop = smoothRing(mesh.points, face.loop, shared, pct);
    const holes = (face.holes ?? []).map((hole) => smoothRing(mesh.points, hole, shared, pct));
    const base = points.length;
    points.push(...loop.points);
    const loopIndices = loop.points.map((_, i) => base + i);
    const holesIndices = holes.map((hole) => {
      const start = points.length;
      points.push(...hole.points);
      return hole.points.map((_, i) => start + i);
    });
    faces.push(holesIndices.length > 0 ? { loop: loopIndices, holes: holesIndices } : { loop: loopIndices });
  }
  return { points, faces, wires: mesh.wires };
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
 * 圆角/平滑共用的折线圆润算法（逐字照 draw 的 `shapekit.js:135-216`）。
 * `pct` 是"沿较短邻边内收的百分比" 0–50；`skip` 是要保留尖角的环内位置。
 */
function fillet(pts: readonly MeshPoint[], closed: boolean, pct: number, segs: number, skip: readonly number[] = []): MeshPoint[] {
  const clean = cleanPoints(pts);
  if (closed && clean.length > 2 && dist(clean[0]!, clean[clean.length - 1]!) < 1e-7) clean.pop();
  const n = clean.length;
  const k = Math.min(Math.max(pct, 0) / 100, 0.5);
  if (k <= 0 || n < 3) return clean.map(([x, y]) => [x, y]);
  const segN = Math.min(Math.max(Math.round(segs), 0), 64);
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
    const l1 = dist(prev, cur);
    const l2 = dist(next, cur);
    if (l1 < 1e-9 || l2 < 1e-9) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    const ux = (prev[0] - cur[0]) / l1;
    const uy = (prev[1] - cur[1]) / l1;
    const vx = (next[0] - cur[0]) / l2;
    const vy = (next[1] - cur[1]) / l2;
    const dot = ux * vx + uy * vy;
    if (dot < -0.999) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    const half = Math.acos(Math.min(Math.max(dot, -1), 1)) / 2;
    const d = k * Math.min(l1, l2);
    const p1: MeshPoint = [cur[0] + ux * d, cur[1] + uy * d];
    const p2: MeshPoint = [cur[0] + vx * d, cur[1] + vy * d];
    let bisx = ux + vx;
    let bisy = uy + vy;
    const bl = Math.hypot(bisx, bisy);
    if (half < 1e-4 || bl < 1e-9 || Math.cos(half) < 1e-6) {
      out.push([cur[0], cur[1]]);
      continue;
    }
    bisx /= bl;
    bisy /= bl;
    const ox = cur[0] + bisx * (d / Math.cos(half));
    const oy = cur[1] + bisy * (d / Math.cos(half));
    const r = d * Math.tan(half);
    const a1 = Math.atan2(p1[1] - oy, p1[0] - ox);
    const a2 = Math.atan2(p2[1] - oy, p2[0] - ox);
    let sweep = a2 - a1;
    while (sweep > Math.PI) sweep -= Math.PI * 2;
    while (sweep < -Math.PI) sweep += Math.PI * 2;
    out.push(p1);
    for (let s = 1; s <= segN; s += 1) {
      const angle = a1 + sweep * (s / (segN + 1));
      out.push([ox + Math.cos(angle) * r, oy + Math.sin(angle) * r]);
    }
    out.push(p2);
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
