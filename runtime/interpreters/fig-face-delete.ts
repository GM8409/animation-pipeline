// 两档删面（draw `doc/topo.js` 的 `meshDeleteFaces` / `meshDeleteFacesClean`）：
//   · 删除整面：只移除面，专属边降级成独立线（Blender Only Faces）；
//   · 删面清边：面 + 只属于它的边一起清掉，公共边与已有独立线保留（Blender Delete Faces）。
// 边是从环推导出来的，所以"清边"就是"不把这些边落成 wire"；点都不动。
import type { Part } from '../../contract/schema/fig.ts';
import { addEdgesOfRings, edgesOfFaces, keyOf, ringsOfFace } from './fig-ring.ts';
import type { Edge, Face } from './fig-ring.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;

const droppedOf = (paint: ShapePaint, indexes: readonly number[]): { drop: Set<number>; kept: Face[]; candidates: Edge[] } => {
  const faces = paint.faces ?? [];
  const drop = new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < faces.length));
  if (drop.size === 0) throw new Error('没有选中的面');
  const kept: Face[] = [];
  const candidates: Edge[] = [];
  faces.forEach((face, i) => {
    if (drop.has(i)) addEdgesOfRings(ringsOfFace(face), candidates);
    else kept.push(face);
  });
  return { drop, kept, candidates };
};

/** 删除整面：只移除面，边界边保留成 wire；点不动。 */
export function deleteFaces(paint: ShapePaint, indexes: readonly number[]): ShapePaint {
  const { kept, candidates } = droppedOf(paint, indexes);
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

/** 删面清边：删面 + 只属于这些面的边一起清掉；没有专属边时退化为仅删面。 */
export function deleteFacesClean(paint: ShapePaint, indexes: readonly number[]): { paint: ShapePaint; facesRemoved: number; edgesRemoved: number } {
  const { drop, kept, candidates } = droppedOf(paint, indexes);
  const keptEdges = edgesOfFaces(kept);
  const wired = new Set((paint.wires ?? []).map(([a, b]) => keyOf(a, b)));
  const gone = new Set<string>();
  for (const [a, b] of candidates) {
    const key = keyOf(a, b);
    if (keptEdges.has(key) || wired.has(key)) continue;
    gone.add(key);
  }
  return { paint: { ...paint, faces: kept }, facesRemoved: drop.size, edgesRemoved: gone.size };
}
