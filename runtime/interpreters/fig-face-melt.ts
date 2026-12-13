// 消融面（draw `doc/topo.js` 的 `meshMeltFaces`）：删面 + 清掉只属于它的边 + 收走只剩自己用的点。
//
// 与「删面清边」的唯一差别是收点：清边把点留在原地等人手动删，
// 消融只收「这个面环上、且剩余面 / 线都不再用」的点——别处早就存在的孤立点不归它管。
// 拆面（M1-09）也复用这条链路：先把面复制成新实例，再在源实例上消融这几面。
import type { Part } from '../../contract/schema/fig.ts';
import { deleteFacesClean } from './fig-face-delete.ts';
import { ringsOfFace } from './fig-ring.ts';
import { compactPoints } from './fig-topo.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;

export type MeltResult = {
  readonly paint: ShapePaint;
  readonly facesRemoved: number;
  readonly edgesRemoved: number;
  readonly pointsRemoved: number;
  /** 被收掉的旧点索引（逐点权重表要按它删行）。 */
  readonly dropped: readonly number[];
};

export function meltFaces(paint: ShapePaint, indexes: readonly number[]): MeltResult {
  const faces = paint.faces ?? [];
  const want = [...new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < faces.length))];
  if (want.length === 0) throw new Error('没有选中的面');
  if (want.length >= faces.length) {
    throw new Error('全部的面都选中了：消融后实例只剩点，要整件删请删部件');
  }

  const own = new Set<number>();
  for (const i of want) for (const ring of ringsOfFace(faces[i]!)) for (const k of ring) own.add(k);

  const clean = deleteFacesClean(paint, want);
  const keep = new Set<number>();
  for (const face of clean.paint.faces ?? []) for (const ring of ringsOfFace(face)) for (const k of ring) keep.add(k);
  for (const [a, b] of clean.paint.wires ?? []) {
    keep.add(a);
    keep.add(b);
  }

  const points = paint.points ?? [];
  const drop = points.map((_, k) => own.has(k) && !keep.has(k));
  const dropped = points.map((_, k) => k).filter((k) => drop[k]);
  if (dropped.length === 0) {
    return { paint: clean.paint, facesRemoved: clean.facesRemoved, edgesRemoved: clean.edgesRemoved, pointsRemoved: 0, dropped };
  }
  const compact = compactPoints(clean.paint, drop);
  return {
    paint: compact.paint,
    facesRemoved: clean.facesRemoved,
    edgesRemoved: clean.edgesRemoved,
    pointsRemoved: compact.removed,
    dropped,
  };
}
