// 显式三角网几何算法：耳切初始三角化 + 面内六边形网格 Steiner 点插入 + 约束 Delaunay 翻转。
//
// 纯几何、不碰 proto：输入是编辑几何的边界点（faces 的 loop/holes 索引指向它），
// 输出 = 边界点 + 追加的内部点 + 三角形（索引直接指向合并后的点表）。
// 边界只吃原始编辑点，不在这里做渲染期平滑（tension）；runtime 需要平滑网格时，
// 用 `triangulateFacesWithInterior` 把平滑后的边界与已有内部点重新拼成合法三角网。
// 之前先做全局 Bowyer-Watson 再翻转恢复约束，在 455 点平滑边界上大量约束恢复失败（交叉 / 重叠）；
// 这里直接从有效耳切拓扑出发，边界约束天然成立，再只翻转非约束边优化质量。
export type TriPoint = readonly [number, number];
export type TriTuple = readonly [number, number, number];
export interface TriFace {
  readonly loop: readonly number[];
  readonly holes?: readonly (readonly number[])[];
}
export interface RefinedTriangulation {
  readonly points: readonly TriPoint[];
  readonly tris: readonly TriTuple[];
  readonly interiorCount: number;
}

import { triangulateFaces } from './fig-texture.ts';

interface P { readonly x: number; readonly y: number }
type LTri = [number, number, number];

const EPS = 1e-9;
const cross = (a: P, b: P, c: P): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const dist2 = (a: P, b: P): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const edgeKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** 点 p 是否在面内（奇偶规则：外环内、洞环外）。 */
function insideRings(p: P, rings: readonly (readonly P[])[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      if ((a.y > p.y) !== (b.y > p.y)) {
        const x = a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y);
        if (p.x < x) inside = !inside;
      }
    }
  }
  return inside;
}

function segmentDist(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function area2OfTri(pts: readonly P[], tri: readonly [number, number, number]): number {
  const a = pts[tri[0]]!; const b = pts[tri[1]]!; const c = pts[tri[2]]!;
  return cross(a, b, c);
}

function orientTri(pts: readonly P[], a: number, b: number, c: number): LTri | null {
  const value = area2OfTri(pts, [a, b, c]);
  if (Math.abs(value) < 1e-12) return null;
  return value > 0 ? [a, b, c] : [a, c, b];
}

/** p 严格落在 CCW 三角形内部（边界上的网格点跳过以免产生退化三角形）。 */
function inTriStrict(a: P, b: P, c: P, p: P): boolean {
  return cross(a, b, p) > 1e-10 && cross(b, c, p) > 1e-10 && cross(c, a, p) > 1e-10;
}

/** p 是否在 CCW 三角形 abc 的外接圆内（Delaunay 判据，严格带容差）。 */
function inCircle(a: P, b: P, c: P, p: P): boolean {
  const ax = a.x - p.x; const ay = a.y - p.y;
  const bx = b.x - p.x; const by = b.y - p.y;
  const cx = c.x - p.x; const cy = c.y - p.y;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const det = a2 * (bx * cy - cx * by) - b2 * (ax * cy - cx * ay) + c2 * (ax * by - bx * ay);
  return det > 1e-9 * (a2 + b2 + c2 + 1);
}

/**
 * 若边 uv 的两个相邻三角形构成的四边形是凸的、且 w2 落在 (u,v,w1) 外接圆内，返回翻转后的三角形表。
 * 两个新三角形都按 CCW 定向；不合法返回 null。
 */
function flipIfDelaunay(pts: readonly P[], tris: readonly LTri[], u: number, v: number, t1: number, t2: number): LTri[] | null {
  if (t2 < 0) return null;
  const tri1 = tris[t1]!; const tri2 = tris[t2]!;
  const w1 = tri1.find((index) => index !== u && index !== v);
  const w2 = tri2.find((index) => index !== u && index !== v);
  if (w1 === undefined || w2 === undefined) return null;
  const pu = pts[u]!; const pv = pts[v]!;
  const pw1 = pts[w1]!; const pw2 = pts[w2]!;
  // 四边形凸性：w1,w2 分居 uv 两侧，同时 u,v 也分居 w1w2 两侧。
  const s1 = cross(pu, pv, pw1); const s2 = cross(pu, pv, pw2);
  if (!((s1 > EPS && s2 < -EPS) || (s1 < -EPS && s2 > EPS))) return null;
  const s3 = cross(pw1, pw2, pu); const s4 = cross(pw1, pw2, pv);
  if (!((s3 > EPS && s4 < -EPS) || (s3 < -EPS && s4 > EPS))) return null;
  const ccw = orientTri(pts, u, v, w1);
  if (ccw === null) return null;
  if (!inCircle(pts[ccw[0]]!, pts[ccw[1]]!, pts[ccw[2]]!, pw2)) return null;
  const n1 = orientTri(pts, u, w1, w2);
  const n2 = orientTri(pts, v, w2, w1);
  if (n1 === null || n2 === null) return null;
  const out = tris.slice();
  out[t1] = n1;
  out[t2] = n2;
  return out;
}

function gridPoints(verts: readonly P[], outer: readonly P[], holes: readonly (readonly P[])[], spacing: number): P[] {
  const rings = [outer, ...holes];
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of outer) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  let s = Math.max(spacing, 1e-5);
  const area = Math.max(0, (x1 - x0) * (y1 - y0));
  if (area / (s * s) > 3000) s = Math.sqrt(area / 3000);
  const constraints: [P, P][] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) constraints.push([ring[i]!, ring[(i + 1) % ring.length]!]);
  }
  const out: P[] = [];
  const rowH = s * 0.8660254;
  let row = 0;
  for (let y = y0 + s * 0.55; y < y1 - s * 0.25 && row < 4000; y += rowH, row += 1) {
    const shift = row % 2 === 0 ? 0.5 : 1;
    for (let x = x0 + s * shift; x < x1 - s * 0.2; x += s) {
      const p = { x, y };
      if (!insideRings(p, rings)) continue;
      if (constraints.some(([a, b]) => segmentDist(p, a, b) < s * 0.32)) continue;
      if (verts.some((v) => dist2(v, p) < (s * 0.28) ** 2)) continue;
      out.push(p);
    }
  }
  return out;
}

/**
 * 对一组边界环 + 固定内部点做合法三角化。
 * `verts` 是边界点表，`rings` 指向 verts 的每个环（外环 + 洞），`extra` 是不在环上的内部点。
 * 返回局部索引三角形：0..verts.length-1 是边界点，verts.length+j 是 extra[j]。
 */
function buildRingsTriangulation(
  verts: readonly P[],
  rings: readonly { readonly start: number; readonly count: number }[],
  extra: readonly P[],
): { readonly tris: LTri[]; readonly usedExtra: readonly number[] } {
  const boundaryCount = verts.length;
  const pts: P[] = [...verts, ...extra];
  const tuples = verts.map((p): [number, number] => [p.x, p.y]);
  const loop = Array.from({ length: rings[0]?.count ?? 0 }, (_v, i) => (rings[0]?.start ?? 0) + i);
  const faceHoles = rings.slice(1).map((ring) => Array.from({ length: ring.count }, (_v, i) => ring.start + i));
  // 1) 耳切拿到有效、无重叠的初始三角化（边界约束天然完整）。
  let tris: LTri[] = [];
  for (const tri of triangulateFaces(tuples, [{ loop, holes: faceHoles }])) {
    const next = orientTri(pts, tri[0], tri[1], tri[2]);
    if (next !== null) tris.push(next);
  }
  if (tris.length === 0) return { tris: [], usedExtra: [] };

  // 边界环约束：环上相邻点的边永远不能被翻转；不同环上的原始边界点之间的桥接边也不翻转。
  const constraints = new Set<string>();
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i += 1) {
      const a = ring.start + i;
      const b = ring.start + ((i + 1) % ring.count);
      if (a !== b) constraints.add(edgeKey(a, b));
    }
  }
  const ringOf = new Array<number>(boundaryCount).fill(-1);
  rings.forEach((ring, ringIndex) => {
    for (let i = 0; i < ring.count; i += 1) ringOf[ring.start + i] = ringIndex;
  });

  // 2) 把内部点逐个插进包含它的三角形（1 分 3），保持平面三角剖分。
  for (let pi = boundaryCount; pi < pts.length; pi += 1) {
    const p = pts[pi]!;
    let hit = -1;
    for (let ti = 0; ti < tris.length; ti += 1) {
      const [a, b, c] = tris[ti]!;
      if (inTriStrict(pts[a]!, pts[b]!, pts[c]!, p)) { hit = ti; break; }
    }
    if (hit < 0) continue;
    const [a, b, c] = tris[hit]!;
    const t1 = orientTri(pts, a, b, pi);
    const t2 = orientTri(pts, b, c, pi);
    const t3 = orientTri(pts, c, a, pi);
    if (t1 === null || t2 === null || t3 === null) continue;
    tris.splice(hit, 1, t1, t2, t3);
  }

  // 3) 约束 Delaunay 翻转：只翻转非约束、非桥接的内部边，兼守凸性。
  // 用增量边表 + 待检查边栈（每次翻转 O(1) 更新），避免每翻一条边就重建整张表。
  interface EdgeSlot { u: number; v: number; list: number[] }
  const edgeMap = new Map<string, EdgeSlot>();
  const addTriEdges = (ti: number): void => {
    const tri = tris[ti]!;
    for (let e = 0; e < 3; e += 1) {
      const a = tri[e]!; const b = tri[(e + 1) % 3]!;
      const key = edgeKey(a, b);
      const slot = edgeMap.get(key);
      if (slot === undefined) edgeMap.set(key, { u: a, v: b, list: [ti] });
      else slot.list.push(ti);
    }
  };
  const removeTriEdges = (ti: number): void => {
    const tri = tris[ti]!;
    for (let e = 0; e < 3; e += 1) {
      const key = edgeKey(tri[e]!, tri[(e + 1) % 3]!);
      const slot = edgeMap.get(key);
      if (slot === undefined) continue;
      slot.list = slot.list.filter((index) => index !== ti);
      if (slot.list.length === 0) edgeMap.delete(key);
    }
  };
  tris.forEach((_tri, ti) => addTriEdges(ti));
  const flippable = (slot: EdgeSlot): boolean => {
    if (slot.list.length !== 2) return false;
    if (constraints.has(edgeKey(slot.u, slot.v))) return false;
    if (ringOf[slot.u]! >= 0 && ringOf[slot.v]! >= 0 && ringOf[slot.u] !== ringOf[slot.v]) return false;
    return true;
  };
  const queue: string[] = [];
  const queued = new Set<string>();
  const enqueue = (key: string): void => {
    if (queued.has(key)) return;
    const slot = edgeMap.get(key);
    if (slot === undefined || !flippable(slot)) return;
    queued.add(key);
    queue.push(key);
  };
  for (const [key, slot] of edgeMap) if (flippable(slot)) { queued.add(key); queue.push(key); }
  const maxFlips = Math.max(2000, tris.length * 20);
  let flippedCount = 0;
  while (queue.length > 0 && flippedCount < maxFlips) {
    const key = queue.pop()!;
    queued.delete(key);
    const slot = edgeMap.get(key);
    if (slot === undefined || !flippable(slot)) continue;
    const t1 = slot.list[0]!; const t2 = slot.list[1]!;
    const next = flipIfDelaunay(pts, tris, slot.u, slot.v, t1, t2);
    if (next === null) continue;
    removeTriEdges(t1);
    removeTriEdges(t2);
    tris = next;
    addTriEdges(t1);
    addTriEdges(t2);
    flippedCount += 1;
    for (const ti of [t1, t2]) {
      const tri = tris[ti]!;
      for (let e = 0; e < 3; e += 1) enqueue(edgeKey(tri[e]!, tri[(e + 1) % 3]!));
    }
  }

  const usedExtra = [...new Set(tris.flat().filter((index) => index >= boundaryCount))]
    .map((index) => index - boundaryCount)
    .sort((a, b) => a - b);
  return { tris, usedExtra };
}

function triangulateFaceRings(
  verts: readonly P[],
  rings: readonly { readonly start: number; readonly count: number }[],
  spacing: number,
): { tris: LTri[]; interior: P[] } {
  const boundaryCount = verts.length;
  const ringPts = rings.map((ring) => verts.slice(ring.start, ring.start + ring.count));
  const outer = ringPts[0] ?? [];
  const holes = ringPts.slice(1);
  const grid = gridPoints(verts, outer, holes, spacing);
  const built = buildRingsTriangulation(verts, rings, grid);
  const remap = new Map<number, number>();
  const interior = built.usedExtra.map((j, i) => {
    remap.set(boundaryCount + j, boundaryCount + i);
    return grid[j]!;
  });
  return {
    tris: built.tris.map((tri): LTri => [
      tri[0] < boundaryCount ? tri[0] : remap.get(tri[0])!,
      tri[1] < boundaryCount ? tri[1] : remap.get(tri[1])!,
      tri[2] < boundaryCount ? tri[2] : remap.get(tri[2])!,
    ]),
    interior,
  };
}

/**
 * 对已有边界环 + 指定内部点集合做三角化（不生成新点），三角形索引直接指向 `points`。
 * 用于 runtime：边界可以是平滑后的显示轮廓，内部点仍然是编辑几何里的那批内部点。
 * 落在面外的内部点（例如平滑内收后落到轮廓外）会跳过；找不到约束的退化输入返回空表。
 */
export function triangulateFacesWithInterior(
  points: readonly TriPoint[],
  faces: readonly TriFace[],
  interiorIndices: readonly number[],
): TriTuple[] {
  const out: TriTuple[] = [];
  const remaining = [...new Set(interiorIndices)].filter((index) => points[index] !== undefined);
  for (const face of faces) {
    if (face.loop.length < 3) continue;
    const localVerts: P[] = [];
    const globalOf: number[] = [];
    const rings: { start: number; count: number }[] = [];
    const addRing = (indices: readonly number[]): void => {
      const start = localVerts.length;
      for (const index of indices) {
        const p = points[index];
        if (p === undefined) continue;
        localVerts.push({ x: p[0], y: p[1] });
        globalOf.push(index);
      }
      rings.push({ start, count: localVerts.length - start });
    };
    addRing(face.loop);
    for (const hole of face.holes ?? []) addRing(hole);
    if (localVerts.length < 3) continue;
    const ringPts = rings.map((ring) => localVerts.slice(ring.start, ring.start + ring.count));
    const outer = ringPts[0] ?? [];
    const holes = ringPts.slice(1);
    const extraPts: P[] = [];
    const extraIds: number[] = [];
    const still: number[] = [];
    for (const index of remaining) {
      const p = points[index]!;
      const point = { x: p[0], y: p[1] };
      if (!insideRings(point, [outer, ...holes])) { still.push(index); continue; }
      extraPts.push(point);
      extraIds.push(index);
    }
    remaining.length = 0;
    remaining.push(...still);
    const built = buildRingsTriangulation(localVerts, rings, extraPts);
    for (const tri of built.tris) {
      out.push(tri.map((index): number => (
        index < localVerts.length ? globalOf[index]! : extraIds[index - localVerts.length]!
      )) as [number, number, number]);
    }
  }
  return out;
}

/** 对一组面（可带洞）做细化三角化；`spacing` 是目标网格边长（<=0 自动按包围盒估）。 */
export function refineTriangulate(
  points: readonly TriPoint[],
  faces: readonly TriFace[],
  spacing: number,
): RefinedTriangulation {
  const outPoints: TriPoint[] = points.map(([x, y]) => [x, y]);
  const outTris: TriTuple[] = [];
  for (const face of faces) {
    if (face.loop.length < 3) continue;
    const localVerts: P[] = [];
    const globalOf: number[] = [];
    const rings: { start: number; count: number }[] = [];
    const addRing = (indices: readonly number[]): void => {
      const start = localVerts.length;
      for (const index of indices) {
        const p = points[index];
        if (p === undefined) continue;
        localVerts.push({ x: p[0], y: p[1] });
        globalOf.push(index);
      }
      rings.push({ start, count: localVerts.length - start });
    };
    addRing(face.loop);
    for (const hole of face.holes ?? []) addRing(hole);
    if (localVerts.length < 3) continue;
    const result = triangulateFaceRings(localVerts, rings, spacing);
    const interiorBase = outPoints.length;
    for (const p of result.interior) outPoints.push([p.x, p.y]);
    for (const tri of result.tris) {
      const mapped = tri.map((index) => (index < localVerts.length ? globalOf[index]! : interiorBase + (index - localVerts.length))) as [number, number, number];
      outTris.push(mapped);
    }
  }
  return { points: outPoints, tris: outTris, interiorCount: outPoints.length - points.length };
}