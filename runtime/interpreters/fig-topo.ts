// B8l · 几何实例的拓扑最小闭环：边中点加点 / 删点
//
// 点表是唯一索引空间（draw `doc/topo.js` 的 `insertPointRaw` / `linkPointOnEdge` /
// `meshDeletePoints`）。这一版只做两支：
//   · `insertPointOnEdge`：在已有边（面环 / 洞环 / wire）上插一个点，所有引用一起重排；
//   · `deletePoint`：删一个点，环自动接上，少于 3 点的面破环并把剩余边降级成 wire。
// 改点 / 建面 / 洞 / 合并分割还没有；它们要一起进编辑事务，不能这里顺手长。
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
