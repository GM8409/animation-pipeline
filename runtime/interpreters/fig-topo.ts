// B8l · 几何实例的拓扑最小闭环：边中点加点 / 删点
//
// 点表是唯一索引空间（draw `doc/topo.js` 的 `insertPointRaw` / `linkPointOnEdge` /
// `meshDeletePoints`）。这一版只做两支：
//   · `insertPointOnEdge`：在已有边（面环 / 洞环 / wire）上插一个点，所有引用一起重排；
//   · `addPoint`：面内自由加点，追加孤立点（不挂任何环，等"连接两点"再连线）；
//   · `connectPoints`：两点之间加一条 wire；闭合环 → 删除内面的挖洞在 `fig-cut.ts`；
//   · `deletePoint`：删一个点，环自动接上，少于 3 点的面破环并把剩余边降级成 wire。
// 洞的交互入口 / 合并分割还没有；它们要一起进编辑事务，不能这里顺手长。
import type { Part } from '../../contract/schema/fig.ts';
import round4 from '../round.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
type Ring = readonly number[];
type Face = { readonly loop: number[]; readonly holes?: number[][] };
type Edge = [number, number];

const keyOf = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

function ringsOf(paint: ShapePaint): Ring[] {
  const out: Ring[] = [];
  for (const face of paint.faces ?? []) {
    out.push(face.loop);
    for (const hole of face.holes ?? []) out.push(hole);
  }
  return out;
}

/** 面环 / 洞环 / wire 的全部无向边；给画布做"靠近哪条边"的命中，不做拓扑。 */
export function shapeEdges(paint: ShapePaint): Edge[] {
  const out: Edge[] = [];
  const seen = new Set<string>();
  const add = (a: number, b: number): void => {
    const key = keyOf(a, b);
    if (seen.has(key)) return;
    seen.add(key);
    out.push([a, b]);
  };
  for (const ring of ringsOf(paint)) {
    for (let i = 0; i < ring.length; i++) add(ring[i]!, ring[(i + 1) % ring.length]!);
  }
  for (const [a, b] of paint.wires ?? []) add(a, b);
  return out;
}

/** 两点连线：加一条 wire；已是面边 / wire 的点对直接拒绝（draw `meshConnectPoints`）。 */
export function connectPoints(paint: ShapePaint, a: number, b: number): ShapePaint {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (a === b || a < 0 || b < 0 || a >= points.length || b >= points.length) {
    throw new Error('需要两个不同的点才能连线');
  }
  if (shapeEdges(paint).some(([x, y]) => (x === a && y === b) || (x === b && y === a))) {
    throw new Error('这两个点已经相连');
  }
  return { ...paint, wires: [...(paint.wires ?? []), [a, b]] };
}

/** 面内自由加点：追加一个**不属于任何环 / wire** 的孤立点，返回新索引（点表末尾）。 */
export function addPoint(paint: ShapePaint, point: readonly [number, number]): ShapePaint {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) throw new Error('新点坐标必须是有限数');
  return { ...paint, points: [...points.map((p) => [p[0], p[1]] as [number, number]), [round4(point[0]), round4(point[1])]] };
}

/** 在边 (a,b) 上插一个点；共享这条边的所有面环 / 洞环 / wire 一起插入索引。 */
export function insertPointOnEdge(paint: ShapePaint, a: number, b: number, point: readonly [number, number]): ShapePaint {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (a === b || a < 0 || b < 0 || a >= points.length || b >= points.length) {
    throw new Error(`边 (${a},${b}) 的端点必须不同且落在点表内`);
  }
  if (!shapeEdges(paint).some(([x, y]) => (x === a && y === b) || (x === b && y === a))) {
    throw new Error(`点 ${a} 与 ${b} 之间没有边`);
  }
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) throw new Error('新点坐标必须是有限数');
  const pos = a + 1;
  const far = b >= pos ? b + 1 : b;
  const nextPoints = points.map((p) => [p[0], p[1]] as [number, number]);
  nextPoints.splice(pos, 0, [round4(point[0]), round4(point[1])]);
  const shift = (i: number): number => (i >= pos ? i + 1 : i);

  const insertInRing = (ring: Ring): number[] => {
    const out = ring.map(shift);
    for (let i = 0; i < out.length; i++) {
      const x = out[i]!;
      const y = out[(i + 1) % out.length]!;
      if ((x === a && y === far) || (x === far && y === a)) {
        out.splice(i + 1, 0, pos);
        break;
      }
    }
    return out;
  };
  const faces: Face[] = (paint.faces ?? []).map((face) => {
    const holes = face.holes?.map(insertInRing);
    return { loop: insertInRing(face.loop), ...(holes === undefined ? {} : { holes }) };
  });
  const wires: Edge[] = [];
  for (const [x, y] of paint.wires ?? []) {
    const sx = shift(x);
    const sy = shift(y);
    if ((sx === a && sy === far) || (sx === far && sy === a)) {
      wires.push([sx, pos], [pos, sy]);
    } else {
      wires.push([sx, sy]);
    }
  }
  return { ...paint, points: nextPoints, faces, ...(wires.length ? { wires } : {}) };
}

/**
 * 删一个点：外环自动接上；少于 3 点的面销毁，它剩下的边降级成 wire。
 * 洞环同理，但洞环破掉时 draw 不把它的边补成 wire（这里照 draw，不自行发明）。
 */
export function deletePoint(paint: ShapePaint, index: number): ShapePaint {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (!Number.isInteger(index) || index < 0 || index >= points.length) throw new Error(`点 ${index} 不在 0..${points.length - 1}`);
  if (points.length - 1 < 2) throw new Error('剩余点数不足 2 个：请直接删除整块部件');
  const remap = points.map((_, i) => (i === index ? -1 : i > index ? i - 1 : i));
  const nextPoints = points.filter((_, i) => i !== index).map((p) => [round4(p[0]), round4(p[1])] as [number, number]);

  const keptEdges = new Set<string>();
  const droppedEdges: Edge[] = [];
  const faces: Face[] = [];
  for (const face of paint.faces ?? []) {
    const loop = face.loop.map((i) => remap[i]!).filter((i) => i >= 0);
    if (loop.length < 3) {
      for (let i = 0; i < loop.length; i++) droppedEdges.push([loop[i]!, loop[(i + 1) % loop.length]!]);
      continue;
    }
    const holes: number[][] = [];
    for (const hole of face.holes ?? []) {
      const mapped = hole.map((i) => remap[i]!).filter((i) => i >= 0);
      if (mapped.length >= 3) holes.push(mapped);
    }
    faces.push({ loop, ...(holes.length ? { holes } : {}) });
    for (const ring of [loop, ...holes]) {
      for (let i = 0; i < ring.length; i++) keptEdges.add(keyOf(ring[i]!, ring[(i + 1) % ring.length]!));
    }
  }

  const wires: Edge[] = [];
  const seen = new Set<string>();
  const addWire = (a: number, b: number): void => {
    if (a === b) return;
    const key = keyOf(a, b);
    if (keptEdges.has(key) || seen.has(key)) return;
    seen.add(key);
    wires.push([a, b]);
  };
  for (const [a, b] of paint.wires ?? []) {
    const ra = remap[a]!;
    const rb = remap[b]!;
    if (ra >= 0 && rb >= 0) addWire(ra, rb);
  }
  for (const [a, b] of droppedEdges) addWire(a, b);

  return { ...paint, points: nextPoints, faces, ...(wires.length ? { wires } : {}) };
}

function ringsOfFace(face: Face): Ring[] {
  return [face.loop, ...(face.holes ?? [])];
}

/** 细分段数：draw 的 2–32（`clamp(Math.round(n), 2, 32)`），非法值不猜，直接拒绝。 */
function segsOf(n: number): number {
  const segs = Math.round(n);
  if (!Number.isFinite(n) || segs < 2 || segs > 32) throw new Error(`细分段数要在 2–32 之间，收到 ${n}`);
  return segs;
}

/**
 * 一条边均分 `n` 段（draw `meshSplitEdge`）：在 (a,b) 上依次插 n-1 个点，
 * 每插一个点，后面待处理的边索引整体 +1。坐标用**原始两点**线性插值，
 * 所以反复插不会累积误差。
 */
function splitOneEdge(paint: ShapePaint, a0: number, b0: number, n: number): ShapePaint {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  const [a, b] = a0 < b0 ? [a0, b0] : [b0, a0];
  const pa = points[a]!;
  const pb = points[b]!;
  let out = paint;
  let cur = a;
  let far = b;
  for (let k = 1; k < n; k++) {
    const t = k / n;
    out = insertPointOnEdge(out, cur, far, [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t]);
    far += 1;
    cur += 1;
  }
  return out;
}

/**
 * 批量细分（draw `subdivideSelectedEdges`）：每条边均分 `n` 段，共享边两侧面环一起插，
 * wire 折线同样拆开。每条原边展开成 n 条子边；索引会平移，所以待处理边边做边重映射。
 */
export function subdivideEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[], n: number): ShapePaint {
  const segs = segsOf(n);
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (edges.length === 0) throw new Error('先在「线」里选中要细分的边');
  const exists = new Set(shapeEdges(paint).map(([a, b]) => keyOf(a, b)));
  for (const [a, b] of edges) {
    if (a === b || a < 0 || b < 0 || a >= points.length || b >= points.length) throw new Error(`边 (${a},${b}) 的端点必须不同且落在点表内`);
    if (!exists.has(keyOf(a, b))) throw new Error(`点 ${a} 与 ${b} 之间没有边`);
  }
  let out = paint;
  const pending = edges.map(([a, b]) => (a < b ? [a, b] : [b, a]) as [number, number]);
  while (pending.length > 0) {
    const [a, b] = pending.shift()!;
    const pos = a + 1; // 这条边会插进 n-1 个点，第一个落在 a+1
    out = splitOneEdge(out, a, b, segs);
    // 已经处理完的边从表里拿掉了，剩下的边只要端点 >= 插入位置就整体后移 n-1
    for (const edge of pending) {
      if (edge[0] >= pos) edge[0] += segs - 1;
      if (edge[1] >= pos) edge[1] += segs - 1;
    }
  }
  return out;
}

function ringHasEdge(ring: Ring, a: number, b: number): boolean {
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i]!;
    const y = ring[(i + 1) % ring.length]!;
    if ((x === a && y === b) || (x === b && y === a)) return true;
  }
  return false;
}

function addEdgesOfRings(rings: readonly Ring[], out: Edge[]): void {
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) out.push([ring[i]!, ring[(i + 1) % ring.length]!]);
  }
}

function edgesOfFaces(faces: readonly Face[]): Set<string> {
  const out = new Set<string>();
  for (const face of faces) {
    for (const ring of ringsOfFace(face)) {
      for (let i = 0; i < ring.length; i++) out.add(keyOf(ring[i]!, ring[(i + 1) % ring.length]!));
    }
  }
  return out;
}

/** 删面：只移除面，边界边保留成 wire；点不动。 */
export function deleteFaces(paint: ShapePaint, indexes: readonly number[]): ShapePaint {
  const faces = paint.faces ?? [];
  const drop = new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < faces.length));
  if (drop.size === 0) throw new Error('没有选中的面');
  const kept: Face[] = [];
  const candidates: Edge[] = [];
  faces.forEach((face, i) => {
    if (drop.has(i)) addEdgesOfRings(ringsOfFace(face), candidates);
    else kept.push(face);
  });
  const keptEdges = edgesOfFaces(kept);
  const wires: Edge[] = [];
  const seen = new Set<string>();
  const addWire = (a: number, b: number): void => {
    if (a === b) return;
    const key = keyOf(a, b);
    if (keptEdges.has(key) || seen.has(key)) return;
    seen.add(key);
    wires.push([a, b]);
  };
  for (const [a, b] of paint.wires ?? []) addWire(a, b);
  for (const [a, b] of candidates) addWire(a, b);
  return { ...paint, faces: kept, ...(wires.length ? { wires } : {}) };
}

/** 删边：边消失、点保留；外环引用它的面销毁，面剩余边降级 wire；洞环边只解除洞标记。 */
export function deleteEdges(paint: ShapePaint, edges: readonly (readonly [number, number])[]): ShapePaint {
  const selected = new Map<string, Edge>();
  for (const [a, b] of edges) {
    if (a === b || a < 0 || b < 0 || a >= (paint.points?.length ?? 0) || b >= (paint.points?.length ?? 0)) {
      throw new Error(`边 (${a},${b}) 的端点必须不同且落在点表内`);
    }
    selected.set(keyOf(a, b), [a, b]);
  }
  if (selected.size === 0) throw new Error('没有选中的边');
  const exists = new Set(shapeEdges(paint).map(([a, b]) => keyOf(a, b)));
  for (const key of selected.keys()) {
    if (!exists.has(key)) throw new Error(`边 ${key} 不在面环 / 洞里`);
  }
  const kept: Face[] = [];
  const candidates: Edge[] = [];
  const faces = paint.faces ?? [];
  for (const face of faces) {
    if ([...selected.values()].some(([a, b]) => ringHasEdge(face.loop, a, b))) {
      addEdgesOfRings(ringsOfFace(face), candidates);
      continue;
    }
    const holes: number[][] = [];
    for (const hole of face.holes ?? []) {
      const hit = [...selected.values()].some(([a, b]) => ringHasEdge(hole, a, b));
      if (hit) addEdgesOfRings([hole], candidates);
      else holes.push([...hole]);
    }
    kept.push({ loop: [...face.loop], ...(holes.length ? { holes } : {}) });
  }
  const keptEdges = edgesOfFaces(kept);
  const wires: Edge[] = [];
  const seen = new Set<string>();
  const addWire = (a: number, b: number): void => {
    if (a === b) return;
    const key = keyOf(a, b);
    if (selected.has(key) || keptEdges.has(key) || seen.has(key)) return;
    seen.add(key);
    wires.push([a, b]);
  };
  for (const [a, b] of paint.wires ?? []) addWire(a, b);
  for (const [a, b] of candidates) addWire(a, b);
  return { ...paint, faces: kept, ...(wires.length ? { wires } : {}) };
}
