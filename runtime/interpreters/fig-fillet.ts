// 几何圆角（draw `doc/fillet.js`）：内收插点，写回 points / 环 / wire——圆角不是渲染参数。
//
// 移植口径：
// - 凸角切料、凹角补料；θ≈180° 退化成沿边细分（`fig-fillet-corner.ts`）；
// - 面 / 洞环上的角：两条邻边必须"只被一个环用"且顶点用量为 1（共享角跳过，避免撕公共边）；
// - 边圆角按选中的边集精确处理：纯独立线链整链重写，含环边的链逐角判断，跨环角 / 分支链跳过；
// - 完成后把被倒掉的角点压掉（`compact`），索引整体重映射。
import type { Part } from '../../contract/schema/fig.ts';
import { filletCorner, ringOrient } from './fig-fillet-corner.ts';
import type { CornerStats } from './fig-fillet-edge.ts';
import { planEdgeCorners, pushArc, rebuildWires, spliceRings } from './fig-fillet-edge.ts';
import { compact, edgeComponents, edgeRingRefs, keyOf, meshOf, usageOf } from './fig-fillet-mesh.ts';
import type { Edge, Mesh } from './fig-fillet-mesh.ts';
import round4 from '../round.ts';

export { filletCorner, ringOrient } from './fig-fillet-corner.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;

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

function buildRing(mesh: Mesh, ring: readonly number[], pct: number, segs: number | null, usage: ReturnType<typeof usageOf>, newPts: [number, number][], stats: CornerStats): number[] {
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
  // 对齐 draw：幅度退回 0 = 还原基准（调用方传 `from` 基准快照时，这里直接返回它）。
  if (!(pct > 0)) return { paint, corners: 0, skipped: 0, added: 0, drop: [] };
  const mesh = meshOf(paint);
  if (mesh.points.length === 0) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  const idxs = [...new Set(faceIdxs)].filter((i) => i >= 0 && i < mesh.faces.length);
  if (idxs.length === 0) throw new Error('先选中要圆角的面');
  const usage = usageOf(mesh);
  const newPts: [number, number][] = [];
  const stats: CornerStats = { corners: 0, skipped: 0, drop: new Set() };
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

/** 边圆角：按选中边集精确倒角，返回新几何 + 倒角后链上的新边（供重新选中）。 */
export function filletEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[], pct: number, segs: number | null): FilletResult & { readonly chainEdges: Edge[] } {
  // 同面圆角：幅度 0 表示还原基准，不抛错。
  if (!(pct > 0)) return { paint, corners: 0, skipped: 0, added: 0, drop: [], chainEdges: [] };
  const mesh = meshOf(paint);
  if (mesh.points.length === 0) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  const uniq = new Map<string, Edge>();
  for (const [a, b] of edges) uniq.set(keyOf(a, b), [a, b]);
  const links = [...uniq.values()];
  if (links.length === 0) throw new Error('先选中要圆角的边');
  const newPts: [number, number][] = [];
  const stats: CornerStats = { corners: 0, skipped: 0, drop: new Set() };
  // 三段的边界就是这张计划表：定角（不动 mesh）→ 弧插进环 → 重建 wire。
  const plan = planEdgeCorners({
    mesh,
    links,
    comps: edgeComponents(links),
    refs: edgeRingRefs(mesh),
    usage: usageOf(mesh),
    pct,
    segs,
    newPts,
    stats,
  });
  if (stats.corners === 0) throw new Error(plan.reasons[0] ?? '没有可圆角的角：先选中两条相邻边（端点、跨环角会跳过）');
  mesh.points.push(...newPts.map(([x, y]) => [x, y] as [number, number]));
  spliceRings(mesh, plan.ringPlans, plan.insets);
  let chainEdges = rebuildWires(mesh, plan.wirePlans, plan.insets);
  for (const cs of plan.chainSeqs) {
    for (let i = 0; i + 1 < cs.seq.length; i++) chainEdges.push([cs.seq[i]!, cs.seq[i + 1]!]);
    if (cs.closed && cs.seq.length > 2) chainEdges.push([cs.seq[cs.seq.length - 1]!, cs.seq[0]!]);
  }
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
