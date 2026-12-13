// 删边 + 两端点（draw `meshDeleteEdgeVertices`）：边和它两端的点一起硬删，**不修复环**。
// 含被删点的面整块销毁、含被删点的洞解除标记；被销毁环的其余边降级成 wire（点还在的才留）。
//
// 与 `deleteEdges` 的区别：那个只删边、点全留着，面退成 wire；这个连点一起没了。
import type { Part } from '../../contract/schema/fig.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;
type Face = { readonly loop: number[]; readonly holes?: number[][] };
type Edge = [number, number];

const keyOf = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

const ringEdgesOf = (ring: readonly number[]): Edge[] => ring.map((index, i) => [index, ring[(i + 1) % ring.length]!]);

export type EdgePointsResult = { readonly paint: ShapePaint; readonly dropped: number[]; readonly facesRemoved: number; readonly holesRemoved: number };

export function deleteEdgesWithPoints(paint: ShapePaint, edges: readonly (readonly [number, number])[]): EdgePointsResult {
  const points = paint.points;
  if (points === undefined) throw new Error('没有最终点集：先把紧凑矩形展开成 points');
  if (edges.length === 0) throw new Error('先选中要删的边');
  const drop = new Set<number>();
  const uniq = new Map<string, Edge>();
  for (const [a, b] of edges) {
    if (a === b) throw new Error(`边 (${a},${b}) 两端相同`);
    if (a < 0 || b < 0 || a >= points.length || b >= points.length) throw new Error(`边 (${a},${b}) 的端点不在 0..${points.length - 1}`);
    uniq.set(keyOf(a, b), [a, b]);
    drop.add(a);
    drop.add(b);
  }
  if (points.length - drop.size < 2) throw new Error('剩余点数不足 2 个：请直接删除整块部件');

  const remap: number[] = [];
  let kept = 0;
  for (let i = 0; i < points.length; i++) remap.push(drop.has(i) ? -1 : kept++);
  const nextPoints = points.filter((_p, i) => !drop.has(i));

  const faces: Face[] = [];
  const candidates: Edge[] = [];
  let facesRemoved = 0;
  let holesRemoved = 0;
  for (const face of paint.faces ?? []) {
    if (face.loop.some((i) => drop.has(i))) {
      facesRemoved += 1;
      candidates.push(...ringEdgesOf(face.loop));
      for (const hole of face.holes ?? []) candidates.push(...ringEdgesOf(hole));
      continue;
    }
    const holes: number[][] = [];
    for (const hole of face.holes ?? []) {
      if (hole.some((i) => drop.has(i))) {
        holesRemoved += 1;
        candidates.push(...ringEdgesOf(hole));
        continue;
      }
      holes.push(hole.map((i) => remap[i]!));
    }
    faces.push({ loop: face.loop.map((i) => remap[i]!), ...(holes.length > 0 ? { holes } : {}) });
  }

  const keptEdges = new Set<string>();
  for (const face of faces) {
    for (const ring of [face.loop, ...(face.holes ?? [])]) {
      for (const [a, b] of ringEdgesOf(ring)) keptEdges.add(keyOf(a, b));
    }
  }
  const wires: Edge[] = [];
  const seen = new Set<string>();
  const addWire = (a: number, b: number): void => {
    if (a < 0 || b < 0 || a === b) return;
    const key = keyOf(a, b);
    if (keptEdges.has(key) || seen.has(key)) return;
    seen.add(key);
    wires.push([a, b]);
  };
  for (const [a, b] of paint.wires ?? []) addWire(remap[a]!, remap[b]!);
  for (const [a, b] of candidates) addWire(remap[a]!, remap[b]!);

  const { wires: _dropped, ...base } = paint;
  return {
    paint: { ...base, points: nextPoints, faces, ...(wires.length > 0 ? { wires } : {}) },
    dropped: [...drop].sort((a, b) => a - b),
    facesRemoved,
    holesRemoved,
  };
}
