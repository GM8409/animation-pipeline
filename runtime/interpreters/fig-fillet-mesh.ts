// 圆角要用的网格查询（draw `mesh.js` + `remap.js` 的那几件）：用量统计、边集分量、环引用、压点。
// 只算几何与索引，不碰 DOM / 撤销栈；操作层在 `fig-fillet.ts`。
export type Face = { loop: number[]; holes?: number[][] };
export type Edge = [number, number];
export type Mesh = { points: [number, number][]; faces: Face[]; wires: Edge[] };

export const keyOf = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
export { round4 };

type ShapePaint = { readonly points?: readonly (readonly [number, number])[]; readonly faces?: readonly { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] }[]; readonly wires?: readonly (readonly [number, number])[] };

/** 从不可变 paint 造一份可改的网格副本；`paintOf` 再写回去。 */
export const meshOf = (paint: ShapePaint): Mesh => ({
  points: (paint.points ?? []).map(([x, y]) => [x, y] as [number, number]),
  faces: (paint.faces ?? []).map((face) => ({ loop: [...face.loop], ...(face.holes === undefined ? {} : { holes: face.holes.map((hole) => [...hole]) }) })),
  wires: (paint.wires ?? []).map(([a, b]) => [a, b] as Edge),
});

/** 每条边 / 每个点被几个环（面外环 + 洞环 + 独立线）用。 */
export function usageOf(mesh: Mesh): { edgeUse: Map<string, number>; vertUse: Map<number, number> } {
  const edgeUse = new Map<string, number>();
  const vertUse = new Map<number, number>();
  const mark = (ring: readonly number[]): void => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      vertUse.set(a, (vertUse.get(a) ?? 0) + 1);
      const key = keyOf(a, b);
      edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
    }
  };
  for (const face of mesh.faces) {
    mark(face.loop);
    for (const hole of face.holes ?? []) mark(hole);
  }
  for (const comp of edgeComponents(mesh.wires)) {
    for (const v of comp.verts) vertUse.set(v, (vertUse.get(v) ?? 0) + 1);
    for (const index of comp.edgeIdxs) {
      const [a, b] = mesh.wires[index]!;
      const key = keyOf(a, b);
      edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
    }
  }
  return { edgeUse, vertUse };
}

export type Component = { edgeIdxs: number[]; verts: number[]; closed: boolean; branch: boolean; ordered: number[] | null };

/** 任意边集的连通分量：open / closed / branch；`ordered` 只在能顺序走通时给出。 */
export function edgeComponents(edges: readonly Edge[]): Component[] {
  const adj = new Map<number, { to: number; edge: number }[]>();
  const push = (from: number, to: number, edge: number): void => {
    const list = adj.get(from);
    if (list === undefined) adj.set(from, [{ to, edge }]);
    else list.push({ to, edge });
  };
  edges.forEach(([a, b], i) => {
    push(a, b, i);
    push(b, a, i);
  });
  const seen = new Set<number>();
  const out: Component[] = [];
  for (let i = 0; i < edges.length; i++) {
    if (seen.has(i)) continue;
    const edgeIdxs: number[] = [];
    const verts: number[] = [];
    const stack = [i];
    seen.add(i);
    while (stack.length > 0) {
      const ei = stack.pop()!;
      edgeIdxs.push(ei);
      const [a, b] = edges[ei]!;
      for (const v of [a, b]) {
        if (!verts.includes(v)) verts.push(v);
        for (const nb of adj.get(v) ?? []) {
          if (!seen.has(nb.edge)) {
            seen.add(nb.edge);
            stack.push(nb.edge);
          }
        }
      }
    }
    const deg = new Map<number, number>();
    for (const idx of edgeIdxs) {
      const [a, b] = edges[idx]!;
      deg.set(a, (deg.get(a) ?? 0) + 1);
      deg.set(b, (deg.get(b) ?? 0) + 1);
    }
    const ends = verts.filter((v) => deg.get(v) === 1);
    const closed = ends.length === 0 && verts.every((v) => deg.get(v) === 2);
    let branch = !closed && !(ends.length === 2 && verts.every((v) => {
      const d = deg.get(v) ?? 0;
      return d === 1 || d === 2;
    }));
    let ordered: number[] | null = null;
    if (!branch) {
      ordered = walkChain(edges, edgeIdxs, closed ? verts[0]! : ends[0]!);
      if (ordered.length !== verts.length) ordered = null;
      if (ordered === null) branch = true;
    }
    out.push({ edgeIdxs, verts, closed, branch, ordered });
  }
  return out;
}

export function walkChain(edges: readonly Edge[], edgeIdxs: readonly number[], start: number): number[] {
  const adj = new Map<number, { to: number; edge: number }[]>();
  const push = (from: number, to: number, edge: number): void => {
    const list = adj.get(from);
    if (list === undefined) adj.set(from, [{ to, edge }]);
    else list.push({ to, edge });
  };
  for (const ei of edgeIdxs) {
    const [a, b] = edges[ei]!;
    push(a, b, ei);
    push(b, a, ei);
  }
  const used = new Set<number>();
  const out: number[] = [start];
  let cur = start;
  let prev = -1;
  for (let guard = 0; guard <= edgeIdxs.length; guard++) {
    const list = adj.get(cur) ?? [];
    const nb = list.find((item) => !used.has(item.edge) && item.to !== prev) ?? list.find((item) => !used.has(item.edge));
    if (nb === undefined) break;
    used.add(nb.edge);
    prev = cur;
    cur = nb.to;
    out.push(cur);
    if (cur === out[0]) break;
  }
  if (out.length > 1 && out[out.length - 1] === out[0]) out.pop();
  return out;
}

/** 每条边被哪些环引用：`face:hole`（hole = -1 是外环）。 */
export function edgeRingRefs(mesh: Mesh): Map<string, { face: number; hole: number }[]> {
  const map = new Map<string, { face: number; hole: number }[]>();
  mesh.faces.forEach((face, fi) => {
    const scan = (ring: readonly number[], hi: number): void => {
      for (let i = 0; i < ring.length; i++) {
        const key = keyOf(ring[i]!, ring[(i + 1) % ring.length]!);
        const list = map.get(key);
        if (list === undefined) map.set(key, [{ face: fi, hole: hi }]);
        else list.push({ face: fi, hole: hi });
      }
    };
    scan(face.loop, -1);
    (face.holes ?? []).forEach((hole, hi) => scan(hole, hi));
  });
  return map;
}

/** 把被倒掉的角点压掉；失败（环破 / wire 端点没了）就不压，返回 null。 */
export function compact(mesh: Mesh, drop: Set<number>): number[] | null {
  if (drop.size === 0) return null;
  let kept = 0;
  const remap = mesh.points.map((_p, i) => (drop.has(i) ? -1 : kept++));
  const bad = mesh.faces.some((face) => [face.loop, ...(face.holes ?? [])].some((ring) => ring.some((i) => i < 0 || i >= remap.length) || ring.filter((i) => remap[i]! >= 0).length < 3))
    || mesh.wires.some(([a, b]) => remap[a]! < 0 || remap[b]! < 0);
  if (bad) return null;
  mesh.points = mesh.points.filter((_p, i) => !drop.has(i));
  mesh.faces = mesh.faces.map((face) => {
    const mapRing = (ring: readonly number[]): number[] => ring.filter((i) => remap[i]! >= 0).map((i) => remap[i]!);
    const holes = (face.holes ?? []).map(mapRing).filter((hole) => hole.length >= 3);
    return { loop: mapRing(face.loop), ...(holes.length > 0 ? { holes } : {}) };
  });
  mesh.wires = mesh.wires.map(([a, b]) => [remap[a]!, remap[b]!] as Edge);
  return remap;
}
