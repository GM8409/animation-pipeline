// 几何圆角（draw `doc/fillet.js`）：内收插点，写回 points / 环 / wire——圆角不是渲染参数。
//
// 移植口径：
// - 凸角切料、凹角补料；θ≈180° 退化成沿边细分（`fig-fillet-corner.ts`）；
// - 面 / 洞环上的角：两条邻边必须"只被一个环用"且顶点用量为 1（共享角跳过，避免撕公共边）；
// - 边圆角按选中的边集精确处理：纯独立线链整链重写，含环边的链逐角判断，跨环角 / 分支链跳过；
// - 完成后把被倒掉的角点压掉（`compact`），索引整体重映射。
import type { Part } from '../../contract/schema/fig.ts';
import { filletCorner, ringOrient } from './fig-fillet-corner.ts';
import { compact, edgeComponents, edgeRingRefs, keyOf, meshOf, round4, usageOf } from './fig-fillet-mesh.ts';
import type { Component, Edge, Mesh } from './fig-fillet-mesh.ts';

export { filletCorner, ringOrient } from './fig-fillet-corner.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
type Stats = { corners: number; skipped: number; drop: Set<number> };

/** 把可改网格写回不可变 paint（去空 `wires`，坐标收 4 位）。 */
const writePaint = (paint: ShapePaint, mesh: Mesh): ShapePaint => {
  const { wires: _old, ...base } = paint;
  return {
    ...base,
    points: mesh.points.map(([x, y]) => [round4(x), round4(y)] as [number, number]),
    faces: mesh.faces,
    ...(mesh.wires.length > 0 ? { wires: mesh.wires } : {}),
  };
};

const pushArc = (mesh: Mesh, newPts: [number, number][], arc: readonly [number, number][], out: number[]): void => {
  for (const p of arc) {
    newPts.push(p);
    out.push(mesh.points.length + newPts.length - 1);
  }
};

function buildRing(mesh: Mesh, ring: readonly number[], pct: number, segs: number | null, usage: ReturnType<typeof usageOf>, newPts: [number, number][], stats: Stats): number[] {
  const n = ring.length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const cur = ring[i]!;
    const prev = ring[(i - 1 + n) % n]!;
    const next = ring[(i + 1) % n]!;
    if ((usage.edgeUse.get(keyOf(prev, cur)) ?? 0) !== 1 || (usage.edgeUse.get(keyOf(cur, next)) ?? 0) !== 1 || (usage.vertUse.get(cur) ?? 0) !== 1) {
      out.push(cur);
      stats.skipped += 1;
      continue;
    }
    const arc = filletCorner(mesh.points[prev]!, mesh.points[cur]!, mesh.points[next]!, pct, segs);
    if (arc === null) {
      out.push(cur);
      stats.skipped += 1;
      continue;
    }
    stats.corners += 1;
    stats.drop.add(cur);
    pushArc(mesh, newPts, arc, out);
  }
  return out;
}

function buildChain(mesh: Mesh, comp: Component, pct: number, segs: number | null, usage: ReturnType<typeof usageOf>, newPts: [number, number][], stats: Stats): number[] | null {
  const ordered = comp.ordered;
  if (ordered === null || ordered.length < 3) return null;
  const n = ordered.length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!comp.closed && (i === 0 || i === n - 1)) {
      out.push(ordered[i]!);
      continue;
    }
    const cur = ordered[i]!;
    const prev = ordered[(i - 1 + n) % n]!;
    const next = ordered[(i + 1) % n]!;
    if ((usage.edgeUse.get(keyOf(prev, cur)) ?? 0) !== 1 || (usage.edgeUse.get(keyOf(cur, next)) ?? 0) !== 1 || (usage.vertUse.get(cur) ?? 0) !== 1) {
      out.push(cur);
      stats.skipped += 1;
      continue;
    }
    const arc = filletCorner(mesh.points[prev]!, mesh.points[cur]!, mesh.points[next]!, pct, segs);
    if (arc === null) {
      out.push(cur);
      stats.skipped += 1;
      continue;
    }
    stats.corners += 1;
    stats.drop.add(cur);
    pushArc(mesh, newPts, arc, out);
  }
  return out;
}

export type FilletResult = {
  readonly paint: ShapePaint;
  readonly corners: number;
  readonly skipped: number;
  readonly added: number;
  /** 被压掉的旧点索引（调用方按它同步 `wts`）。 */
  readonly drop: number[];
};

/** 面圆角：对选中面的外环和每个洞环分别内收插点。 */
export function filletFaces(paint: ShapePaint, faceIdxs: readonly number[], pct: number, segs: number | null): FilletResult {
  const mesh = meshOf(paint);
  if (mesh.points.length === 0) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  const idxs = [...new Set(faceIdxs)].filter((i) => i >= 0 && i < mesh.faces.length);
  if (idxs.length === 0) throw new Error('先选中要圆角的面');
  if (!(pct > 0)) throw new Error('圆角幅度为 0');
  const usage = usageOf(mesh);
  const newPts: [number, number][] = [];
  const stats: Stats = { corners: 0, skipped: 0, drop: new Set() };
  const changes: { face: number; hole: number; ring: number[] }[] = [];
  for (const fi of idxs) {
    const face = mesh.faces[fi]!;
    if (face.loop.length >= 3) changes.push({ face: fi, hole: -1, ring: buildRing(mesh, face.loop, pct, segs, usage, newPts, stats) });
    (face.holes ?? []).forEach((hole, hi) => {
      if (hole.length >= 3) changes.push({ face: fi, hole: hi, ring: buildRing(mesh, hole, pct, segs, usage, newPts, stats) });
    });
  }
  if (stats.corners === 0) throw new Error('没有可圆角的角点：共享角保持尖角（避免撕裂公共边）');
  mesh.points.push(...newPts.map(([x, y]) => [x, y] as [number, number]));
  for (const ch of changes) {
    const face = mesh.faces[ch.face];
    if (face === undefined) continue;
    if (ch.hole < 0) face.loop = ch.ring;
    else (face.holes ??= [])[ch.hole] = ch.ring;
  }
  const drop = [...stats.drop].sort((a, b) => a - b);
  compact(mesh, stats.drop);
  return { paint: writePaint(paint, mesh), corners: stats.corners, skipped: stats.skipped, added: newPts.length, drop };
}

type EdgePlan = { oldKeys: Set<string>; seq: number[]; closed: boolean };

/** 边圆角：按选中边集精确倒角，返回新几何 + 倒角后链上的新边（供重新选中）。 */
export function filletEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[], pct: number, segs: number | null): FilletResult & { readonly chainEdges: Edge[] } {
  const mesh = meshOf(paint);
  if (mesh.points.length === 0) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  const uniq = new Map<string, Edge>();
  for (const [a, b] of edges) uniq.set(keyOf(a, b), [a, b]);
  const links = [...uniq.values()];
  if (links.length === 0) throw new Error('先选中要圆角的边');
  if (!(pct > 0)) throw new Error('圆角幅度为 0');
  const refs = edgeRingRefs(mesh);
  const usage = usageOf(mesh);
  const comps = edgeComponents(links);
  const newPts: [number, number][] = [];
  const stats: Stats = { corners: 0, skipped: 0, drop: new Set() };
  const reasons: string[] = [];
  const cornerAt = new Set<number>();
  const ringPlans = new Map<string, { cur: number; prev: number; arcIdxs: number[] }[]>();
  const insets = new Map<string, { anchor: number; idx: number; exclude: string }[]>();
  const addTo = <T>(map: Map<string, T[]>, key: string, item: T): void => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [item]);
    else list.push(item);
  };
  const wirePlans: EdgePlan[] = [];
  const chainSeqs: { seq: number[]; closed: boolean }[] = [];

  for (const comp of comps) {
    if (comp.branch || comp.ordered === null) {
      reasons.push('选中的边有分支，无法确定圆角顺序');
      continue;
    }
    const ordered = comp.ordered;
    const n = ordered.length;
    const pureWire = comp.edgeIdxs.every((ei) => (refs.get(keyOf(links[ei]![0], links[ei]![1])) ?? []).length === 0);
    if (pureWire) {
      const seq = buildChain(mesh, comp, pct, segs, usage, newPts, stats);
      if (seq !== null) wirePlans.push({ oldKeys: new Set(comp.edgeIdxs.map((ei) => keyOf(links[ei]![0], links[ei]![1]))), seq, closed: comp.closed });
      continue;
    }
    const paths: number[][] = [];
    for (let i = 0; i < n; i++) {
      if (!comp.closed && (i === 0 || i === n - 1)) {
        paths.push([ordered[i]!]);
        continue;
      }
      const cur = ordered[i]!;
      const prev = ordered[(i - 1 + n) % n]!;
      const next = ordered[(i + 1) % n]!;
      const r1 = refs.get(keyOf(prev, cur)) ?? [];
      const r2 = refs.get(keyOf(cur, next)) ?? [];
      if (r1.length === 0 && r2.length === 0) {
        paths.push([cur]);
        stats.skipped += 1;
        continue;
      }
      const common = r1.find((ref) => r2.some((other) => other.face === ref.face && other.hole === ref.hole));
      if (common === undefined) {
        paths.push([cur]);
        stats.skipped += 1;
        if (!reasons.includes('有角点的两条邻边分属不同的环，已跳过')) reasons.push('有角点的两条邻边分属不同的环，已跳过');
        continue;
      }
      if (cornerAt.has(cur)) {
        paths.push([cur]);
        stats.skipped += 1;
        continue;
      }
      const ring = common.hole < 0 ? mesh.faces[common.face]!.loop : (mesh.faces[common.face]!.holes ?? [])[common.hole]!;
      const ai = ring.indexOf(cur);
      const rn = ring.length;
      if (ai < 0 || ring.filter((v) => v === cur).length !== 1 || (ring[(ai - 1 + rn) % rn] !== prev && ring[(ai + 1) % rn] !== prev)) {
        paths.push([cur]);
        stats.skipped += 1;
        continue;
      }
      const arc = filletCorner(mesh.points[prev]!, mesh.points[cur]!, mesh.points[next]!, pct, segs);
      if (arc === null) {
        paths.push([cur]);
        stats.skipped += 1;
        continue;
      }
      cornerAt.add(cur);
      stats.corners += 1;
      if ((usage.vertUse.get(cur) ?? 0) === 1) stats.drop.add(cur);
      const arcIdxs: number[] = [];
      pushArc(mesh, newPts, arc, arcIdxs);
      const rid = `${common.face}:${common.hole}`;
      addTo(ringPlans, rid, { cur, prev, arcIdxs });
      addTo(insets, keyOf(prev, cur), { anchor: cur, idx: arcIdxs[0]!, exclude: rid });
      addTo(insets, keyOf(cur, next), { anchor: cur, idx: arcIdxs[arcIdxs.length - 1]!, exclude: rid });
      paths.push(arcIdxs);
    }
    const seq = paths.flat();
    if (seq.length >= 2) chainSeqs.push({ seq, closed: comp.closed });
  }

  if (stats.corners === 0) throw new Error(reasons[0] ?? '没有可圆角的角：先选中两条相邻边（端点、跨环角会跳过）');
  mesh.points.push(...newPts.map(([x, y]) => [x, y] as [number, number]));

  const spliceRing = (ring: readonly number[], rid: string): number[] | null => {
    const plans = ringPlans.get(rid) ?? [];
    const n = ring.length;
    let out: number[] = [];
    let changed = false;
    for (let i = 0; i < n; i++) {
      const v = ring[i]!;
      const w = ring[(i + 1) % n]!;
      const plan = plans.find((item) => item.cur === v);
      if (plan !== undefined && ring[(i - 1 + n) % n] === plan.prev) {
        out = out.concat(plan.arcIdxs);
        changed = true;
      } else if (plan !== undefined && ring[(i + 1) % n] === plan.prev) {
        out = out.concat([...plan.arcIdxs].reverse());
        changed = true;
      } else {
        out.push(v);
      }
      for (const t of insets.get(keyOf(v, w)) ?? []) {
        if (t.exclude === rid) continue;
        if (t.anchor === v || t.anchor === w) {
          out.push(t.idx);
          changed = true;
        }
      }
    }
    return changed ? out : null;
  };
  mesh.faces.forEach((face, fi) => {
    const loop = spliceRing(face.loop, `${fi}:-1`);
    if (loop !== null) face.loop = loop;
    (face.holes ?? []).forEach((hole, hi) => {
      const next = spliceRing(hole, `${fi}:${hi}`);
      if (next !== null) (face.holes ??= [])[hi] = next;
    });
  });

  const dropKeys = new Set<string>();
  for (const plan of wirePlans) for (const key of plan.oldKeys) dropKeys.add(key);
  const outWires: Edge[] = [];
  const seen = new Set<string>();
  const addWire = (a: number, b: number): void => {
    if (a === b) return;
    const key = keyOf(a, b);
    if (seen.has(key)) return;
    seen.add(key);
    outWires.push([a, b]);
  };
  for (const [a, b] of mesh.wires) {
    if (dropKeys.has(keyOf(a, b))) continue;
    const ins = insets.get(keyOf(a, b)) ?? [];
    const nodes: number[] = [a];
    for (const t of ins) if (t.anchor === a) nodes.push(t.idx);
    for (const t of ins) if (t.anchor === b) nodes.push(t.idx);
    nodes.push(b);
    for (let i = 0; i + 1 < nodes.length; i++) addWire(nodes[i]!, nodes[i + 1]!);
  }
  let chainEdges: Edge[] = [];
  for (const plan of wirePlans) {
    for (let i = 0; i + 1 < plan.seq.length; i++) {
      addWire(plan.seq[i]!, plan.seq[i + 1]!);
      chainEdges.push([plan.seq[i]!, plan.seq[i + 1]!]);
    }
    if (plan.closed && plan.seq.length > 2) {
      const a = plan.seq[plan.seq.length - 1]!;
      const b = plan.seq[0]!;
      addWire(a, b);
      chainEdges.push([a, b]);
    }
  }
  for (const cs of chainSeqs) {
    for (let i = 0; i + 1 < cs.seq.length; i++) chainEdges.push([cs.seq[i]!, cs.seq[i + 1]!]);
    if (cs.closed && cs.seq.length > 2) chainEdges.push([cs.seq[cs.seq.length - 1]!, cs.seq[0]!]);
  }
  mesh.wires = outWires;
  const drop = [...stats.drop].sort((a, b) => a - b);
  const remap = compact(mesh, stats.drop);
  if (remap !== null) chainEdges = chainEdges.map(([a, b]) => [remap[a]!, remap[b]!] as Edge).filter(([a, b]) => a >= 0 && b >= 0);
  const cSeen = new Set<string>();
  chainEdges = chainEdges.filter(([a, b]) => {
    const key = keyOf(a, b);
    if (cSeen.has(key)) return false;
    cSeen.add(key);
    return true;
  });
  return { paint: writePaint(paint, mesh), corners: stats.corners, skipped: stats.skipped, added: newPts.length, drop, chainEdges };
}
