// 几何编辑用的多边形小件：点在多边形内 / 线段相交 / 边链成环 / 环面积。
// 只服务 `runtime/interpreters` 内的 fig 拓扑（洞、切面），不是共享 lib。
export type Pt = readonly [number, number];

/** even-odd 射线法；点正好落在边上按 drill 规则可能来回，调用方只用于"面内/洞内"粗判。 */
export function pointInPoly(point: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i]!;
    const pj = poly[j]!;
    const crosses = (pi[1] > point[1]) !== (pj[1] > point[1]);
    if (crosses && point[0] < ((pj[0] - pi[0]) * (point[1] - pi[1])) / (pj[1] - pi[1]) + pi[0]) inside = !inside;
  }
  return inside;
}

/** 两条线段严格相交（共享端点不算）。 */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const orient = (p: Pt, q: Pt, r: Pt): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

/** 无向边集合串成若干简单环；任一顶点度 ≠ 2（分叉 / 开口）= null。 */
export function chainRings(edges: readonly (readonly [number, number])[]): number[][] | null {
  const adj = new Map<number, number[]>();
  for (const [a, b] of edges) {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  }
  for (const list of adj.values()) if (list.length !== 2) return null;
  const rings: number[][] = [];
  const used = new Set<number>();
  for (const start of adj.keys()) {
    if (used.has(start)) continue;
    const ring: number[] = [];
    let prev = -1;
    let cur = start;
    for (;;) {
      ring.push(cur);
      used.add(cur);
      const nb = adj.get(cur)!;
      const next = nb[0] === prev ? nb[1]! : nb[0]!;
      if (next === start) break;
      prev = cur;
      cur = next;
      if (ring.length > edges.length + 1) return null;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** 按索引环从点表取成多边形（缺索引的坏点跳过）：给 fig-mesh 这类「points + 索引环」数据用。 */
export function polyOfRing(ring: readonly number[], points: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const index of ring) {
    const point = points[index];
    if (point !== undefined) out.push(point);
  }
  return out;
}

/** 环面积绝对值（shoelace）。 */
export function ringArea(poly: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
}
