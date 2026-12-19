// 真网格拓扑的边界推导：从 faces 的边邻接关系里找边界环（外边框 / 洞边）、
// 分组外环与洞，以及判断哪些点是网格内部顶点（不在任何边界边上）。
//
// 这一层只读点集 / 面表，不依赖 tension 平滑，也不依赖三角网旁路字段：
// 三角化应用后 faces 本身就是一组真三角面，内部边 = 至少两个面共享的边，
// 只被一个面使用的边才是整个形状的外边框 / 洞边；渲染期平滑只应该作用在这些边界环上。
export type MeshPt = readonly [number, number];
export type MeshFaceLike = {
  readonly loop: readonly number[];
  readonly holes?: readonly (readonly number[])[];
};

export interface RingGroup {
  /** 外环在 loops 里的下标。 */
  readonly outer: number;
  /** 属于这个外环的洞环在 loops 里的下标。 */
  readonly holes: readonly number[];
}

const EMPTY_INTERIOR: ReadonlySet<number> = new Set<number>();
const edgeKey = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

/** 多个面 = 网格 / 多面形状（单个大面 / 带洞面仍走原来的逐环平滑）。 */
export function isMeshShape(faces: readonly MeshFaceLike[] | undefined): boolean {
  return faces !== undefined && faces.length > 1;
}

/** 是否已经是一组真三角面（每个面恰好 3 点、无洞）。 */
export function isTriangleMeshOf(faces: readonly MeshFaceLike[] | undefined): boolean {
  return faces !== undefined
    && faces.length > 1
    && faces.every((face) => face.loop.length === 3 && (face.holes?.length ?? 0) === 0);
}

function countEdges(faces: readonly MeshFaceLike[]): Map<string, { a: number; b: number; n: number }> {
  const out = new Map<string, { a: number; b: number; n: number }>();
  const add = (a: number, b: number): void => {
    if (a === b) return;
    const key = edgeKey(a, b);
    const slot = out.get(key);
    if (slot === undefined) out.set(key, { a, b, n: 1 });
    else slot.n += 1;
  };
  for (const face of faces) {
    for (const ring of [face.loop, ...(face.holes ?? [])]) {
      for (let i = 0; i < ring.length; i += 1) add(ring[i]!, ring[(i + 1) % ring.length]!);
    }
  }
  return out;
}

/** 只被一个面使用的边（整个形状的边界边）的顶点集合。 */
export function boundaryVertexSetOf(faces: readonly MeshFaceLike[]): ReadonlySet<number> {
  const out = new Set<number>();
  for (const edge of countEdges(faces).values()) {
    if (edge.n !== 1) continue;
    out.add(edge.a);
    out.add(edge.b);
  }
  return out;
}

/**
 * 整个形状的边界环：把所有只被一个面使用的边首尾相接成闭环。
 * 正常流形（包括挖掉一个内部三角后的网格）每个边界顶点度数为 2，环会自然闭合；
 * 非流形分叉处走第一条未访问的边，不在这里修拓扑。
 */
export function boundaryLoopsOf(faces: readonly MeshFaceLike[]): number[][] {
  const edges = countEdges(faces);
  const adjacency = new Map<number, number[]>();
  const addNeighbor = (a: number, b: number): void => {
    const list = adjacency.get(a);
    if (list === undefined) adjacency.set(a, [b]);
    else list.push(b);
  };
  for (const edge of edges.values()) {
    if (edge.n !== 1) continue;
    addNeighbor(edge.a, edge.b);
    addNeighbor(edge.b, edge.a);
  }
  const visited = new Set<string>();
  const loops: number[][] = [];
  for (const [key, edge] of edges) {
    if (edge.n !== 1 || visited.has(key)) continue;
    const start = edge.a;
    const loop: number[] = [];
    let prev = edge.a;
    let cur = edge.b;
    let closed = false;
    visited.add(key);
    for (let guard = 0; guard <= edges.size + 4; guard += 1) {
      loop.push(cur);
      if (cur === start) {
        closed = true;
        break;
      }
      const nexts = (adjacency.get(cur) ?? []).filter((n) => !visited.has(edgeKey(cur, n)));
      const next = nexts.find((n) => n !== prev) ?? nexts[0];
      if (next === undefined) break;
      visited.add(edgeKey(cur, next));
      prev = cur;
      cur = next;
    }
    if (closed && loop.length >= 3) loops.push(loop);
  }
  return loops;
}

function pointInRing(point: MeshPt, ring: readonly number[], points: readonly MeshPt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = points[ring[i]!];
    const pj = points[ring[j]!];
    if (pi === undefined || pj === undefined) continue;
    if ((pi[1] > point[1]) !== (pj[1] > point[1])) {
      const x = ((pj[0] - pi[0]) * (point[1] - pi[1])) / (pj[1] - pi[1]) + pi[0];
      if (point[0] < x) inside = !inside;
    }
  }
  return inside;
}

function ringArea(ring: readonly number[], points: readonly MeshPt[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = points[ring[i]!];
    const b = points[ring[(i + 1) % ring.length]!];
    if (a === undefined || b === undefined) continue;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/**
 * 把边界环分成「外环 + 它的洞」：按包含关系找父环；深度偶数 = 外环，
 * 深度奇数 = 洞（挂到最近的偶数深度祖先）。最终交给 triangulateFaces 时
 * 仍会按面积/方向重新规范化，不依赖追踪方向。
 */
export function ringGroupsOf(loops: readonly (readonly number[])[], points: readonly MeshPt[]): RingGroup[] {
  const areas = loops.map((ring) => Math.abs(ringArea(ring, points)));
  const parent = loops.map(() => -1);
  for (let i = 0; i < loops.length; i += 1) {
    const ring = loops[i]!;
    const probe = points[ring[0] ?? -1];
    if (probe === undefined) continue;
    for (let j = 0; j < loops.length; j += 1) {
      if (i === j || areas[j]! <= areas[i]!) continue;
      if (!pointInRing(probe, loops[j]!, points)) continue;
      if (parent[i] === -1 || areas[j]! < areas[parent[i]!]!) parent[i] = j;
    }
  }
  const depthOf = (index: number): number => {
    let depth = 0;
    let cur = parent[index] ?? -1;
    while (cur >= 0 && depth < loops.length) {
      depth += 1;
      cur = parent[cur] ?? -1;
    }
    return depth;
  };
  const groups: RingGroup[] = [];
  for (let i = 0; i < loops.length; i += 1) {
    if (depthOf(i) % 2 === 0) groups.push({ outer: i, holes: [] });
  }
  for (let i = 0; i < loops.length; i += 1) {
    if (depthOf(i) % 2 === 0) continue;
    const owner = parent[i] ?? -1;
    const group = groups.find((item) => item.outer === owner);
    if (group !== undefined) (group.holes as number[]).push(i);
  }
  return groups;
}

/**
 * 网格内部顶点：被面引用、但不在任何边界边上的顶点。
 * 仅作纯几何 / 测试辅助（拓扑查询）；渲染平滑、编辑态显示与命中都一视同仁对待全部真点。
 */
export function meshInteriorVerticesOf(paint: {
  readonly type?: string;
  readonly points?: readonly MeshPt[];
  readonly faces?: readonly MeshFaceLike[];
} | null | undefined): ReadonlySet<number> {
  if (paint === null || paint === undefined || paint.type !== 'shape') return EMPTY_INTERIOR;
  if (paint.points === undefined || paint.faces === undefined || !isMeshShape(paint.faces)) return EMPTY_INTERIOR;
  const boundary = boundaryVertexSetOf(paint.faces);
  const used = new Set<number>();
  for (const face of paint.faces) {
    for (const index of face.loop) used.add(index);
    for (const hole of face.holes ?? []) for (const index of hole) used.add(index);
  }
  const out = new Set<number>();
  for (const index of used) if (!boundary.has(index)) out.add(index);
  return out;
}