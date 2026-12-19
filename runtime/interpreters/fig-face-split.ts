// 拆面 → 新实例（draw `edit.js` 的 `splitFacesOf`）：
// 把选中的面连同它们的点复制成一块新部件，源部件只丢掉这些面。
//
// 源侧不是"删面"而是"消融"：公共边留给相邻面，专属边连点一起收走——
// 不然源实例会剩下一圈空线，看起来像没拆干净。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { meltFaces } from './fig-face-melt.ts';
import { freshPartId } from './fig-order.ts';
import { ringsOfFace } from './fig-ring.ts';
import { meshBoxOf } from './fig-shape.ts';
import { trimDroppedWts } from './fig-weight-trim.ts';
import { partAbilitiesOf, partPointsOf } from './part-kind.ts';
import round4 from '../round.ts';

type ShapePaint = Extract<Part['paint'], { type: 'shape' }>;

export type SplitFacesResult = {
  readonly proto: FigProto;
  /** 新部件的 id（宿主拿它改选择）。 */
  readonly partId: string;
  readonly facesRemoved: number;
  readonly pointsMoved: number;
};

const boxOf = (points: readonly (readonly [number, number])[]) => {
  const box = meshBoxOf(points.map(([x, y]) => [x, y] as [number, number]));
  return { x: round4(box.x), y: round4(box.y), w: round4(box.w), h: round4(box.h) };
};

export function splitFacesOf(proto: FigProto, partId: string, indexes: readonly number[]): SplitFacesResult {
  const index = proto.parts.findIndex((part) => part.id === partId);
  if (index < 0) throw new Error(`原型里没有部件 "${partId}"`);
  const target = proto.parts[index]!;
  if (!partAbilitiesOf(target).geometry) {
    throw new Error(`部件 "${partId}" 没有可编辑的最终点集：先把紧凑矩形展开成 points`);
  }
  if ((target.rot ?? 0) !== 0) throw new Error(`部件 "${partId}" 带自转：先归零自转再拆面`);

  const points = partPointsOf(target)!;
  const paint = target.paint as ShapePaint;
  const faces = paint.faces ?? [];
  const want = [...new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < faces.length))];
  if (want.length === 0) throw new Error('先选中要拆出去的面');
  if (want.length >= faces.length) {
    throw new Error('这是全部的面：拆完源实例只剩点，要整件复制请用「复制部件」');
  }

  const used: number[] = [];
  const seen = new Set<number>();
  for (const i of want) {
    for (const ring of ringsOfFace(faces[i]!)) {
      for (const k of ring) {
        if (!seen.has(k)) {
          seen.add(k);
          used.push(k);
        }
      }
    }
  }
  used.sort((a, b) => a - b);
  const remap = new Map(used.map((k, n) => [k, n]));
  const piecePoints = used.map((k) => [round4(points[k]![0]), round4(points[k]![1])] as [number, number]);
  const pieceFaces = want.map((i) => {
    const rings = ringsOfFace(faces[i]!).map((ring) => ring.map((k) => remap.get(k)!));
    return { loop: rings[0]!, ...(rings.length > 1 ? { holes: rings.slice(1) } : {}) };
  });

  const melted = meltFaces(paint, want);
  const sourceProto: FigProto = {
    ...proto,
    parts: proto.parts.map((part, i) => (i === index ? { ...part, box: boxOf(melted.paint.points!), paint: melted.paint } : part)),
  };
  const trimmed = trimDroppedWts(sourceProto, partId, melted.dropped);

  const pieceId = freshPartId(new Set(proto.parts.map((part) => part.id)));
  const wts = target.wts === undefined
    ? undefined
    : used.map((k): { bone: string; w: number }[] | null => {
        const row = target.wts![k] ?? null;
        return row === null ? null : row.map((w) => ({ bone: w.bone, w: w.w }));
      });
  const keepWts = wts !== undefined && wts.some((row) => row !== null);
  const label = `${target.name ?? target.id} · 分片`;
  const piece: Part = {
    id: pieceId,
    bone: target.bone,
    box: boxOf(piecePoints),
    paint: {
      type: 'shape',
      points: piecePoints,
      faces: pieceFaces,
      ...(paint.fill === undefined ? {} : { fill: paint.fill }),
      ...(paint.stroke === undefined ? {} : { stroke: paint.stroke }),
      ...(paint.lineWidth === undefined ? {} : { lineWidth: paint.lineWidth }),
      ...(paint.tension === undefined ? {} : { tension: paint.tension }),
    },
    name: label.length <= 24 ? label : label.slice(0, 24),
    ...(target.layer === undefined ? {} : { layer: target.layer }),
    ...(target.pivot === undefined ? {} : { pivot: [...target.pivot] as [number, number] }),
    ...(keepWts && wts !== undefined ? { wts } : {}),
    ...(keepWts && target.binds !== undefined ? { binds: [...target.binds] } : {}),
  };

  const parts = [...trimmed.parts];
  parts.splice(index + 1, 0, piece);
  return { proto: { ...trimmed, parts }, partId: pieceId, facesRemoved: melted.facesRemoved, pointsMoved: used.length };
}
