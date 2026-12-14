// 边圆角的三段：定角（plan）→ 弧插进环（splice）→ 重建 wire 与链边（rewire）。
//
// 从 `fig-fillet.ts::filletEdges`（185 行）拆出。拆的理由不是行数，是**读的顺序**：
// 原来"哪些角被跳过、为什么跳过"和"几何怎么改"埋在同一个函数里，调圆角失败只会看到一句 throw，
// 看不到是哪一步先拒的。现在三段各自一屏，数据（ringPlans / insets / wirePlans / chainSeqs）
// 全部从 `planEdgeCorners` 的返回值显式流出，没有模块级变量，也不改任何一步的次序。
import type { Component, Edge, Mesh } from './fig-fillet-mesh.ts';
import { keyOf } from './fig-fillet-mesh.ts';
import { filletCorner } from './fig-fillet-corner.ts';

/** 圆角统计：`drop` 是被倒掉的旧点，调用方按它同步 `wts`。 */
export type CornerStats = { corners: number; skipped: number; drop: Set<number> };
/** 纯独立线链：整链重写，`oldKeys` 是链上要被换掉的旧边。 */
export type EdgePlan = { oldKeys: Set<string>; seq: number[]; closed: boolean };
/** 一个被倒掉的环上角点：`prev` 用来判它朝哪边插。 */
export type RingPlan = { cur: number; prev: number; arcIdxs: number[] };
/** 邻边上的插入点：除自己所在的环（`exclude`）外，其它引用这条边的环也要接上。 */
export type Inset = { anchor: number; idx: number; exclude: string };
export type RingRefs = Map<string, { face: number; hole: number }[]>;
export type Usage = { edgeUse: Map<string, number>; vertUse: Map<number, number> };

export type CornerPlan = {
  ringPlans: Map<string, RingPlan[]>;
  insets: Map<string, Inset[]>;
  wirePlans: EdgePlan[];
  chainSeqs: { seq: number[]; closed: boolean }[];
  /** 跳过原因，按出现顺序；`stats.corners === 0` 时把第一条当报错文案。 */
  reasons: string[];
};

export const pushArc = (mesh: Mesh, newPts: [number, number][], arc: readonly [number, number][], out: number[]): void => {
  for (const p of arc) {
    newPts.push(p);
    out.push(mesh.points.length + newPts.length - 1);
  }
};

/** 纯独立线链的整链重写：端点保留，中间角点逐个换弧。 */
function buildChain(mesh: Mesh, comp: Component, pct: number, segs: number | null, usage: Usage, newPts: [number, number][], stats: CornerStats): number[] | null {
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

/**
 * 单个环上角点的裁决：`keep` = 保持尖角（`reason` 是要报给用户的那句），`arc` = 倒成弧。
 * 跳过条件是这里的全部内容——共享边、跨环角、点不在环上、θ 太直都会走到 `keep`。
 */
type Judgment = { kind: 'keep'; reason?: string } | { kind: 'arc'; arcIdxs: number[]; rid: string; drop: boolean };

function judgeRingCorner(args: {
  mesh: Mesh;
  refs: RingRefs;
  usage: Usage;
  pct: number;
  segs: number | null;
  newPts: [number, number][];
  cornerAt: Set<number>;
  cur: number;
  prev: number;
  next: number;
}): Judgment {
  const { mesh, refs, usage, pct, segs, newPts, cornerAt, cur, prev, next } = args;
  const r1 = refs.get(keyOf(prev, cur)) ?? [];
  const r2 = refs.get(keyOf(cur, next)) ?? [];
  if (r1.length === 0 && r2.length === 0) return { kind: 'keep' };
  const common = r1.find((ref) => r2.some((other) => other.face === ref.face && other.hole === ref.hole));
  if (common === undefined) return { kind: 'keep', reason: '有角点的两条邻边分属不同的环，已跳过' };
  if (cornerAt.has(cur)) return { kind: 'keep' };
  const ring = common.hole < 0 ? mesh.faces[common.face]!.loop : (mesh.faces[common.face]!.holes ?? [])[common.hole]!;
  const ai = ring.indexOf(cur);
  const rn = ring.length;
  if (ai < 0 || ring.filter((v) => v === cur).length !== 1 || (ring[(ai - 1 + rn) % rn] !== prev && ring[(ai + 1) % rn] !== prev)) {
    return { kind: 'keep' };
  }
  const arc = filletCorner(mesh.points[prev]!, mesh.points[cur]!, mesh.points[next]!, pct, segs);
  if (arc === null) return { kind: 'keep' };
  const arcIdxs: number[] = [];
  pushArc(mesh, newPts, arc, arcIdxs);
  return { kind: 'arc', arcIdxs, rid: `${common.face}:${common.hole}`, drop: (usage.vertUse.get(cur) ?? 0) === 1 };
}

/**
 * 第一段：逐个连通分支判角，把结果记成"计划"，不动 mesh（新点只进 `newPts`）。
 * 纯独立线链整链重写成 `wirePlans`；含环边的链逐角判断，落成 `ringPlans`（环上的角）
 * 与 `insets`（邻边上的插入点），链本身作为 `chainSeqs` 供重新选中。
 */
export function planEdgeCorners(args: {
  mesh: Mesh;
  links: readonly Edge[];
  comps: Component[];
  refs: RingRefs;
  usage: Usage;
  pct: number;
  segs: number | null;
  newPts: [number, number][];
  stats: CornerStats;
}): CornerPlan {
  const { mesh, links, comps, refs, usage, pct, segs, newPts, stats } = args;
  const reasons: string[] = [];
  const cornerAt = new Set<number>();
  const ringPlans = new Map<string, RingPlan[]>();
  const insets = new Map<string, Inset[]>();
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
    // `comp.edgeIdxs` 的下标指回调用方传进来的 `links`（去重后的边表），不是 `ordered`。
    const pureWire = comp.edgeIdxs.every((ei) => (refs.get(keyOf(links[ei]![0], links[ei]![1])) ?? []).length === 0);
    if (pureWire) {
      const seq = buildChain(mesh, comp, pct, segs, usage, newPts, stats);
      const oldKeys = new Set(comp.edgeIdxs.map((ei) => keyOf(links[ei]![0], links[ei]![1])));
      if (seq !== null) wirePlans.push({ oldKeys, seq, closed: comp.closed });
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
      const verdict = judgeRingCorner({ mesh, refs, usage, pct, segs, newPts, cornerAt, cur, prev, next });
      if (verdict.kind === 'keep') {
        paths.push([cur]);
        stats.skipped += 1;
        if (verdict.reason !== undefined && !reasons.includes(verdict.reason)) reasons.push(verdict.reason);
        continue;
      }
      cornerAt.add(cur);
      stats.corners += 1;
      if (verdict.drop) stats.drop.add(cur);
      addTo(ringPlans, verdict.rid, { cur, prev, arcIdxs: verdict.arcIdxs });
      addTo(insets, keyOf(prev, cur), { anchor: cur, idx: verdict.arcIdxs[0]!, exclude: verdict.rid });
      addTo(insets, keyOf(cur, next), { anchor: cur, idx: verdict.arcIdxs[verdict.arcIdxs.length - 1]!, exclude: verdict.rid });
      paths.push(verdict.arcIdxs);
    }
    const seq = paths.flat();
    if (seq.length >= 2) chainSeqs.push({ seq, closed: comp.closed });
  }
  return { ringPlans, insets, wirePlans, chainSeqs, reasons };
}

/** 第二段：把弧插进环（`ringPlans`），并把邻边插入点接给引用同一条边的其它环（`insets`）。 */
export function spliceRings(mesh: Mesh, ringPlans: Map<string, RingPlan[]>, insets: Map<string, Inset[]>): void {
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
}

/** 第三段：重建 `mesh.wires`（旧链边换掉、其余边上插插入点），返回新链上的边（供重新选中）。 */
export function rebuildWires(mesh: Mesh, wirePlans: EdgePlan[], insets: Map<string, Inset[]>): Edge[] {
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
  const chainEdges: Edge[] = [];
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
  mesh.wires = outWires;
  return chainEdges;
}
