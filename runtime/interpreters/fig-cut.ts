// 面域减除（挖洞 / 切缺口 / 整圈删面）：把一个闭合环围住的区域从面里减掉。
//
// 照 draw `doc/topo.js:864-1060` 的 `meshCutFaceByLoop`：环边必须是实例已有边
// （面边 + wire 的任意组合），用"面边界边异或环边"求剩余边界，不依赖多边形布尔。
import type { Part } from '../../contract/schema/fig.ts';
import { chainRings, pointInPoly, ringArea, segmentsCross } from './fig-poly.ts';
import type { Pt } from './fig-poly.ts';
import { connectPoints } from './fig-topo.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
type Face = { readonly loop: number[]; readonly holes?: number[][] };
type Edge = [number, number];

const keyOf = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

/** 环与面的静态上下文：点、环多边形、环边集合。 */
type CutCtx = {
  readonly points: NonNullable<ShapePaint['points']>;
  readonly loopPoly: Pt[];
  readonly cycle: readonly number[];
  readonly cycleSet: Set<number>;
  readonly cycleEdges: Edge[];
  readonly cycleKeys: Set<string>;
};

const ringEdgesOf = (ring: readonly number[]): Edge[] => ring.map((index, i) => [index, ring[(i + 1) % ring.length]!]);

function contextOf(paint: ShapePaint, cycle: readonly number[]): CutCtx {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (cycle.length < 3) throw new Error('闭合环至少需要 3 个点');
  if ((paint.faces ?? []).length === 0) throw new Error('实例没有面，无法删除内面');
  const loopPoly: Pt[] = [];
  const cycleSet = new Set<number>();
  const cycleEdges: Edge[] = [];
  const cycleKeys = new Set<string>();
  cycle.forEach((index, i) => {
    const p = points[index];
    if (p === undefined) throw new Error('闭合环引用了不存在的点');
    loopPoly.push([p[0], p[1]]);
    cycleSet.add(index);
    const q = cycle[(i + 1) % cycle.length]!;
    cycleEdges.push([index, q]);
    cycleKeys.add(keyOf(index, q));
  });
  return { points, loopPoly, cycle, cycleSet, cycleEdges, cycleKeys };
}

const polyOf = (ctx: CutCtx, ring: readonly number[]): Pt[] => {
  const out: Pt[] = [];
  for (const index of ring) {
    const p = ctx.points[index];
    if (p !== undefined) out.push([p[0], p[1]]);
  }
  return out;
};

const sameAsCycle = (ctx: CutCtx, ring: readonly number[]): boolean =>
  ring.length === ctx.cycle.length && ring.every((index, i) => ctx.cycleKeys.has(keyOf(index, ring[(i + 1) % ring.length]!)));

const inLoopOrShared = (ctx: CutCtx, index: number): boolean => {
  if (ctx.cycleSet.has(index)) return true;
  const pt = ctx.points[index];
  return pt !== undefined && pointInPoly([pt[0], pt[1]], ctx.loopPoly);
};

/** 环是否横穿这条面边界（共享端点不算）。 */
const crossesBoundary = (ctx: CutCtx, a: number, b: number): boolean =>
  ctx.cycleEdges.some(([c, d]) => {
    if (c === a || c === b || d === a || d === b) return false;
    const pa = ctx.points[a]!;
    const pb = ctx.points[b]!;
    const pc = ctx.points[c]!;
    const pd = ctx.points[d]!;
    return segmentsCross([pa[0], pa[1]], [pb[0], pb[1]], [pc[0], pc[1]], [pd[0], pd[1]]);
  });

/** 环边异或面边界后剩下的环 → 新面（面积 + 嵌套深度分外层 / 洞）。 */
function facesOfRings(ctx: CutCtx, rings: readonly (readonly number[])[]): Face[] {
  const metas = rings.map((ring) => {
    const poly = polyOf(ctx, ring);
    return { ring, poly, area: ringArea(poly), outer: true };
  });
  for (const m of metas) {
    let depth = 0;
    for (const other of metas) {
      if (other === m) continue;
      if (m.poly[0] !== undefined && pointInPoly(m.poly[0], other.poly)) depth += 1;
    }
    m.outer = depth % 2 === 0;
  }
  const groups = metas.filter((m) => m.outer).map((m) => ({ loop: [...m.ring], holes: [] as number[][], area: m.area }));
  for (const hole of metas.filter((m) => !m.outer)) {
    let best: (typeof groups)[number] | null = null;
    for (const group of groups) {
      const outer = polyOf(ctx, group.loop);
      if (hole.poly[0] === undefined || !pointInPoly(hole.poly[0], outer)) continue;
      if (best === null || group.area < best.area) best = group;
    }
    if (best !== null) best.holes.push([...hole.ring]);
  }
  return groups.map((group) => ({ loop: group.loop, holes: group.holes }));
}

/** 单个面被环减掉的结果：keep / removed / 新面；不合法抛理由。 */
function cutOneFace(ctx: CutCtx, face: Face): { keep?: Face; removed?: true; faces?: Face[] } {
  const loop = face.loop;
  const holes = face.holes ?? [];
  if (loop.length < 3) return { keep: face };
  const boundary: Edge[] = [...ringEdgesOf(loop)];
  for (const hole of holes) boundary.push(...ringEdgesOf(hole));
  for (const [a, b] of boundary) {
    if (crossesBoundary(ctx, a, b)) throw new Error('闭合线横穿了面边界：请让线沿着已有边，或在边上先加点');
  }

  const shares = ctx.cycleEdges.some(([a, b]) => boundary.some(([x, y]) => keyOf(a, b) === keyOf(x, y)));
  const outerPoly = polyOf(ctx, loop);
  const holePolys = holes.map((ring) => polyOf(ctx, ring));
  let insideCount = 0;
  for (const index of ctx.cycle) {
    const pt = ctx.points[index];
    if (pt === undefined || !pointInPoly([pt[0], pt[1]], outerPoly)) continue;
    if (holePolys.some((poly) => poly.length >= 3 && pointInPoly([pt[0], pt[1]]!, poly))) continue;
    insideCount += 1;
  }
  if (!shares && insideCount === 0) return { keep: face };

  const toggled = new Map<string, Edge>();
  const toggle = (a: number, b: number): void => {
    const key = keyOf(a, b);
    if (toggled.has(key)) toggled.delete(key);
    else toggled.set(key, [a, b]);
  };
  for (const [a, b] of boundary) toggle(a, b);
  for (const [a, b] of ctx.cycleEdges) toggle(a, b);
  const rest = [...toggled.values()];
  if (rest.length === 0) return { removed: true };

  const rings = chainRings(rest);
  if (rings === null) throw new Error('闭合环与面边界只在单点相接，无法确定切割结果；请让它贴着边走或完全放在面内');
  const kept = rings.filter((ring) => sameAsCycle(ctx, ring) || !ring.every((index) => inLoopOrShared(ctx, index)));
  if (kept.length === 0) return { removed: true };
  return { faces: facesOfRings(ctx, kept) };
}

/** 重建 wires：（旧 wire ∪ 旧面边）中不再属于任何新面的边。 */
function rebuildWires(paint: ShapePaint, oldFaces: readonly Face[], finalFaces: readonly Face[]): Edge[] {
  const newKeys = new Set<string>();
  for (const face of finalFaces) {
    for (const ring of [face.loop, ...(face.holes ?? [])]) {
      for (const [a, b] of ringEdgesOf(ring)) newKeys.add(keyOf(a, b));
    }
  }
  const oldFaceEdges: Edge[] = [];
  for (const face of oldFaces) {
    oldFaceEdges.push(...ringEdgesOf(face.loop));
    for (const hole of face.holes ?? []) oldFaceEdges.push(...ringEdgesOf(hole));
  }
  const wires: Edge[] = [];
  const seen = new Set<string>();
  const addWire = (a: number, b: number): void => {
    if (a === b) return;
    const key = keyOf(a, b);
    if (newKeys.has(key) || seen.has(key)) return;
    seen.add(key);
    wires.push([a, b]);
  };
  for (const [a, b] of paint.wires ?? []) addWire(a, b);
  for (const [a, b] of oldFaceEdges) addWire(a, b);
  return wires;
}

/** 弦是否完全落在面的可见区域内（共享端点的边不算相交，中点必须在面内且不在洞内）。 */
function chordInsideFace(paint: ShapePaint, a: number, b: number, face: Face): boolean {
  const points = paint.points ?? [];
  const A = points[a];
  const B = points[b];
  if (A === undefined || B === undefined) return false;
  const rings = [face.loop, ...(face.holes ?? [])];
  for (const ring of rings) {
    for (const [c, d] of ringEdgesOf(ring)) {
      if (c === a || c === b || d === a || d === b) continue;
      const pc = points[c];
      const pd = points[d];
      if (pc === undefined || pd === undefined) return false;
      if (segmentsCross([A[0], A[1]], [B[0], B[1]], [pc[0], pc[1]], [pd[0], pd[1]])) return false;
    }
  }
  const mid: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const outer = face.loop.map((i) => points[i]).filter((p): p is [number, number] => p !== undefined).map((p) => [p[0], p[1]] as Pt);
  if (outer.length < 3 || !pointInPoly(mid, outer)) return false;
  return !(face.holes ?? []).some((ring) => {
    const poly = ring.map((i) => points[i]).filter((p): p is [number, number] => p !== undefined).map((p) => [p[0], p[1]] as Pt);
    return poly.length >= 3 && pointInPoly(mid, poly);
  });
}

/** 同一面外环上的两点把面切成两个面（draw `meshSplitFaceByChord`）；切不动原样返回。 */
export function splitFaceByChord(paint: ShapePaint, a: number, b: number): { paint: ShapePaint; split: boolean } {
  const points = paint.points ?? [];
  if (a === b || points[a] === undefined || points[b] === undefined) return { paint, split: false };
  const faces = paint.faces ?? [];
  for (let fi = 0; fi < faces.length; fi += 1) {
    const face = faces[fi]!;
    const loop = face.loop;
    let pa = loop.indexOf(a);
    let pb = loop.indexOf(b);
    if (pa < 0 || pb < 0) continue;
    let endA = a;
    let endB = b;
    if (pa > pb) {
      [pa, pb] = [pb, pa];
      [endA, endB] = [endB, endA];
    }
    const arcA = loop.slice(pa, pb + 1);
    const arcB = [...loop.slice(pb), ...loop.slice(0, pa + 1)];
    if (arcA.length < 3 || arcB.length < 3) continue;
    if (!chordInsideFace(paint, endA, endB, face)) continue;
    const polyA = arcA.map((i) => points[i]).filter((p): p is [number, number] => p !== undefined).map((p) => [p[0], p[1]] as Pt);
    const polyB = arcB.map((i) => points[i]).filter((p): p is [number, number] => p !== undefined).map((p) => [p[0], p[1]] as Pt);
    const holesA: number[][] = [];
    const holesB: number[][] = [];
    let bad = false;
    for (const hole of face.holes ?? []) {
      let inA = 0;
      let inB = 0;
      for (const index of hole) {
        const q = points[index];
        if (q === undefined) continue;
        if (pointInPoly([q[0], q[1]], polyA)) inA += 1;
        if (pointInPoly([q[0], q[1]], polyB)) inB += 1;
      }
      if (inA > 0 && inB > 0) {
        bad = true;
        break;
      }
      if (inA > 0) holesA.push([...hole]);
      else if (inB > 0) holesB.push([...hole]);
      else {
        bad = true;
        break;
      }
    }
    if (bad) continue;
    const next = [...faces];
    next.splice(fi, 1, { loop: arcA, holes: holesA }, { loop: arcB, holes: holesB });
    const key = keyOf(endA, endB);
    const wires = (paint.wires ?? []).filter(([x, y]) => keyOf(x, y) !== key);
    return { paint: { ...paint, faces: next, ...(wires.length > 0 ? { wires } : {}) }, split: true };
  }
  return { paint, split: false };
}

/** 先连 wire，再尝试沿这条线切面；切不动就只留 wire（draw `edit.js:784-808`）。 */
export function connectAndSplit(paint: ShapePaint, a: number, b: number): ShapePaint {
  const wired = connectPoints(paint, a, b);
  return splitFaceByChord(wired, a, b).paint;
}

/** 选中边围成单一闭合环后减面；环开口 / 分叉 / 多环都拒绝。 */
export function cutByEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[]): ShapePaint {
  const rings = chainRings(edges);
  if (rings === null) throw new Error('选中的线没有围成闭合环（有分叉或开口）');
  if (rings.length !== 1) throw new Error('选中的线围成了多个环，一次只能减一个');
  return cutFaceByLoop(paint, rings[0]!);
}

/**
 * 从选中的独立边建面（draw `meshFillFace`）：只吃 wire，围成单一闭合环就
 * 把这些 wire 收进面环、删掉 wire；面边 / 开口 / 分叉 / 多环都拒绝。
 */
export function fillFaceByEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[]): ShapePaint {
  if (edges.length < 3) throw new Error('至少需要 3 条边才能围成面');
  const wires = paint.wires ?? [];
  const wireKeys = new Set(wires.map(([a, b]) => keyOf(a, b)));
  const uniq = new Map<string, Edge>();
  for (const [a, b] of edges) {
    const key = keyOf(a, b);
    if (a === b) throw new Error(`边 (${a},${b}) 两端相同，围不成面`);
    if (!wireKeys.has(key)) throw new Error('选中的边里有面边：只能从独立边（wire）建面');
    uniq.set(key, [a, b]);
  }
  const links = [...uniq.values()];
  const rings = chainRings(links);
  if (rings === null) throw new Error('选中的边没有围成闭合环（有分叉或开口）');
  if (rings.length !== 1) throw new Error('选中的边围成了多个环，一次只能建一个面');
  const loop = rings[0]!;
  if (loop.length < 3) throw new Error('至少需要 3 条边才能围成面');
  const { wires: _dropped, ...base } = paint;
  const rest = wires.filter(([a, b]) => !uniq.has(keyOf(a, b)));
  return { ...base, faces: [...(paint.faces ?? []), { loop: [...loop] }], ...(rest.length > 0 ? { wires: rest } : {}) };
}

/** 闭合环 `cycle` 圈住的区域从面里减掉；返回新 paint。不合法直接抛理由。 */
export function cutFaceByLoop(paint: ShapePaint, cycle: readonly number[]): ShapePaint {
  const ctx = contextOf(paint, cycle);
  const oldFaces = paint.faces ?? [];
  const nextFaces: Face[] = [];
  let affected = false;
  for (const face of oldFaces) {
    const result = cutOneFace(ctx, face);
    if (result.keep !== undefined) nextFaces.push(result.keep);
    if (result.removed === true) affected = true;
    if (result.faces !== undefined) {
      affected = true;
      nextFaces.push(...result.faces);
    }
  }
  if (!affected) throw new Error('选中的闭合环没有圈住任何面（可能在图形外或已有洞里）');
  const finalFaces = nextFaces.filter((face) => face.loop.length >= 3);
  const wires = rebuildWires(paint, oldFaces, finalFaces);
  return { ...paint, faces: finalFaces, ...(wires.length > 0 ? { wires } : {}) };
}
