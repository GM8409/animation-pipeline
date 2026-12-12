// B8m · 归点视图与笔刷的纯函数
//
// 这一层只回答四件事：
//  1. 选中一根骨后，画布上应该显示哪些点（可见层 + 编辑作用域 + 关系里含这根骨）；
//  2. 每个点的 `off / one / multi` 与权重（唯一事实仍是 `part.wts`）；
//  3. 一次笔刷覆盖哪些点、写完之后权重表长什么样；
//  4. 范围归点按 `bone.wtR` 写哪些点。
//
// 不碰 React、不碰画布、不写盘；host 只把结果画出来、把整张表交回 `weights` 编辑。
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { framesOf } from './fig-frames.ts';
import { layersOf, layerIdOf } from './layers.ts';
import { normalizeWeights, restPointsOf } from './fig-skin.ts';
import type { Weight } from './fig-skin.ts';

export type WeightRow = readonly Weight[] | null;
export type WeightRows = readonly WeightRow[];
export type WeightPointState = 'off' | 'one' | 'multi';
export type WeightOp = 'add' | 'remove' | 'zero';

export interface WeightPointView {
  readonly part: string;
  readonly partName: string;
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly state: WeightPointState;
  readonly weights: readonly Weight[];
}

export interface WeightPartView {
  readonly id: string;
  readonly name: string;
  /** 这根骨能不能往这个部件上加权重（关系里有它）。 */
  readonly canAdd: boolean;
  readonly rows: WeightRows;
  readonly points: readonly WeightPointView[];
}

export interface WeightView {
  readonly parts: readonly WeightPartView[];
  readonly total: number;
  readonly one: number;
  readonly multi: number;
  readonly off: number;
}

/** 这个部件的关系里是否出现这根骨（基准帧 / binds / 任意点权重）。 */
function usesBone(part: Part, bone: string): boolean {
  if (part.bone === bone) return true;
  if (part.binds?.includes(bone) === true) return true;
  return part.wts?.some((row) => row?.some((weight) => weight.bone === bone)) === true;
}

function usesAnyBone(part: Part, bones: ReadonlySet<string>): boolean {
  if (part.bone !== undefined && bones.has(part.bone)) return true;
  if (part.binds?.some((bone) => bones.has(bone)) === true) return true;
  return part.wts?.some((row) => row?.some((weight) => bones.has(weight.bone))) === true;
}

/** 编辑 · 骨架的作用域：选中骨所在的那棵完整骨树。 */
function subtreeOf(proto: FigProto, bone: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const item of proto.bones) {
    if (item.parent === null) continue;
    const list = children.get(item.parent) ?? [];
    list.push(item.id);
    children.set(item.parent, list);
  }
  const out = new Set<string>();
  const stack = [bone];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    for (const child of children.get(id) ?? []) stack.push(child);
  }
  return out;
}

/** 绑定后的全刚体基线：每个点对它的 binds 等权；没有关系就是 null（静止）。 */
function rigidRowsOf(part: Part): WeightRows {
  const points = part.paint.type === 'shape' ? part.paint.points : undefined;
  if (points === undefined) return [];
  const binds = part.binds?.length ? part.binds : (part.bone === undefined ? [] : [part.bone]);
  if (binds.length === 0) return points.map(() => null);
  const w = Math.round((1 / binds.length) * 1e6) / 1e6;
  return points.map(() => binds.map((bone) => ({ bone, w })));
}

/** 部件当前权重表；没有 `wts` 时退回绑定关系铺的全刚体基线。 */
function weightRowsOf(part: Part): WeightRows {
  const points = part.paint.type === 'shape' ? part.paint.points : undefined;
  if (points === undefined) return [];
  if (part.wts !== undefined && part.wts.length === points.length) return part.wts;
  return rigidRowsOf(part);
}

function stateOf(row: WeightRow): WeightPointState {
  if (row === null) return 'off';
  const weights = normalizeWeights(row);
  if (weights.length === 0) return 'off';
  return weights.length === 1 ? 'one' : 'multi';
}

function visiblePart(proto: FigProto, part: Part): boolean {
  if (part.visible === false || part.paint.type !== 'shape' || part.paint.path !== undefined) return false;
  if (part.paint.points === undefined) return false;
  const layer = layersOf(proto).find((item) => item.id === layerIdOf(proto, part));
  return layer?.visible !== false;
}

/**
 * 选中骨在画布上可显示 / 可写的点。
 *
 * 过滤顺序照 draw 的 `weightWritableShapes`：可见层 → 几何点集 → 关系里含选中骨 →
 * 落在选中骨的骨树作用域里。`replace` 是笔刷进行中的临时表，抬手前不写草稿。
 */
export function weightViewOf(
  proto: FigProto,
  bone: string,
  replace: Readonly<Record<string, WeightRows>> = {},
): WeightView {
  const scope = subtreeOf(proto, bone);
  const rest = framesOf(proto, undefined);
  const unit = proto.unit ?? 1;
  const layers = layersOf(proto);
  const parts: WeightPartView[] = [];
  for (const layer of layers) {
    if (layer.visible === false) continue;
    for (const part of proto.parts) {
      if (layerIdOf(proto, part) !== layer.id) continue;
      if (!visiblePart(proto, part)) continue;
      if (!usesBone(part, bone) || !usesAnyBone(part, scope)) continue;
      const points = restPointsOf(part, rest, unit);
      if (points.length === 0) continue;
      const rows = replace[part.id] ?? weightRowsOf(part);
      if (rows.length !== points.length) continue;
      const name = part.name ?? part.id;
      const canAdd = part.binds?.includes(bone) === true || part.bone === bone;
      const pointViews = points.map(([x, y], index): WeightPointView => {
        const row = rows[index] ?? null;
        return { part: part.id, partName: name, index, x, y, state: stateOf(row), weights: normalizeWeights(row ?? []) };
      });
      parts.push({ id: part.id, name, canAdd, rows, points: pointViews });
    }
  }
  const all = parts.flatMap((part) => part.points);
  return {
    parts,
    total: all.length,
    one: all.filter((point) => point.state === 'one').length,
    multi: all.filter((point) => point.state === 'multi').length,
    off: all.filter((point) => point.state === 'off').length,
  };
}

/** 笔刷半径内的原始点索引；没有命中时吸附 2R 内最近的一个点（draw 的 `brushIndicesAt`）。 */
export function brushIndicesAt(points: readonly { readonly x: number; readonly y: number }[], x: number, y: number, radius: number): number[] {
  const r = radius > 0 ? radius : 0.09;
  const out: number[] = [];
  let near = -1;
  let nearD = Infinity;
  points.forEach((point, index) => {
    const d = Math.hypot(point.x - x, point.y - y);
    if (d < nearD) {
      nearD = d;
      near = index;
    }
    if (d <= r) out.push(index);
  });
  if (out.length === 0 && near >= 0 && nearD <= r * 2) out.push(near);
  return out;
}

/** 对一个点写一笔权重；返回新行（不修改入参）。 */
export function applyWeightRow(row: WeightRow, bone: string, op: WeightOp): WeightRow {
  const current = row ?? [];
  if (op === 'add') {
    return normalizeWeights([...current.filter((weight) => weight.bone !== bone), { bone, w: 1 }]);
  }
  const kept = current.filter((weight) => weight.bone !== bone);
  return kept.length === 0 ? null : normalizeWeights(kept);
}

function smoothStep(t: number): number {
  if (!(t > 0)) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function distanceToSegment(point: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const den = dx * dx + dy * dy;
  const t = den === 0 ? 0 : Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / den));
  return Math.hypot(point[0] - (a[0] + dx * t), point[1] - (a[1] + dy * t));
}

/** 一个世界点在当前骨范围半径里的权重比（0 = 半径外 / 该骨没有半径）。 */
function rangeWeightAt(proto: FigProto, bone: string, point: readonly [number, number]): number {
  const target = proto.bones.find((item) => item.id === bone);
  const radius = target?.wtR ?? 0;
  if (target === undefined || radius <= 0) return 0;
  const frame = framesOf(proto, undefined).get(bone);
  if (frame === undefined) return 0;
  const unit = proto.unit ?? 1;
  const rad = (frame.ang * Math.PI) / 180;
  const end: [number, number] = [frame.x + Math.cos(rad) * target.len * unit, frame.y + Math.sin(rad) * target.len * unit];
  const distance = distanceToSegment(point, [frame.x, frame.y], end);
  return distance < radius ? smoothStep(1 - distance / radius) : 0;
}

/**
 * 范围归点：把该骨按 `wtR` 写进它绑定实例的权重表，半径外摘掉该骨。
 * 只改 `wts`，不碰点集与盒；隐藏层也照写（draw 的 `applyRangeWeights` 同一条）。
 */
export interface WeightPatch {
  readonly part: string;
  readonly wts: WeightRows;
  readonly binds?: readonly string[];
}

/**
 * 范围归点：把该骨按 `wtR` 写进它绑定实例的权重表，半径外摘掉该骨。
 * 只产出补丁，不直接改原型；host 把补丁交给一次 `weightsAll` 编辑，撤销 / 取消仍走草稿。
 */
export function rangePatchesOf(proto: FigProto, bone: string): readonly WeightPatch[] {
  const rest = framesOf(proto, undefined);
  const unit = proto.unit ?? 1;
  const out: WeightPatch[] = [];
  for (const part of proto.parts) {
    if (!usesBone(part, bone) || !visiblePart(proto, part)) continue;
    const points = part.paint.type === 'shape' ? part.paint.points : undefined;
    if (points === undefined) continue;
    const world = restPointsOf(part, rest, unit);
    if (world.length !== points.length) continue;
    const rows = weightRowsOf(part);
    let changed = false;
    let added = false;
    const wts = rows.map((row, index): WeightRow => {
      const w = rangeWeightAt(proto, bone, world[index]!);
      if (w > 0) added = true;
      const current = row ?? [];
      const kept = current.filter((weight) => weight.bone !== bone);
      const merged = w > 0 ? normalizeWeights([...kept, { bone, w }]) : (kept.length === 0 ? null : normalizeWeights(kept));
      if (JSON.stringify(merged) !== JSON.stringify(row)) changed = true;
      return merged;
    });
    if (!changed) continue;
    const binds = added ? [...new Set([...(part.binds ?? []), bone])] : part.binds;
    out.push({ part: part.id, wts, ...(binds === undefined ? {} : { binds }) });
  }
  return out;
}

/** 该骨范围半径内的点数（draw 的 `rangeCountOf`）：可见、含该骨、世界点在 wtR 内。 */
export function rangeCountOf(proto: FigProto, bone: string): number {
  const radius = proto.bones.find((item) => item.id === bone)?.wtR ?? 0;
  if (radius <= 0) return 0;
  const rest = framesOf(proto, undefined);
  const unit = proto.unit ?? 1;
  let count = 0;
  for (const part of proto.parts) {
    if (!usesBone(part, bone) || !visiblePart(proto, part)) continue;
    const points = part.paint.type === 'shape' ? part.paint.points : undefined;
    if (points === undefined) continue;
    const world = restPointsOf(part, rest, unit);
    if (world.length !== points.length) continue;
    for (const point of world) if (rangeWeightAt(proto, bone, point) > 0) count += 1;
  }
  return count;
}

/** 权重是否就是 binds 上的等权基线（draw 的 `weightsAreRigid`）。 */
function isRigidWeights(part: Part): boolean {
  const ids = part.binds ?? [];
  const points = part.paint.type === 'shape' ? part.paint.points : undefined;
  if (ids.length === 0) return part.wts === undefined || part.wts.every((row) => row === null || row.length === 0);
  if (part.wts === undefined || points === undefined || part.wts.length !== points.length) return false;
  const share = 1 / ids.length;
  return part.wts.every(
    (row) => row !== null && row.length === ids.length && row.every((weight) => Math.abs(weight.w - share) < 1e-6),
  );
}

/** 还有没有可重置的东西：任意骨有 wtR，或有 binds 的部件不是等权基线。 */
export function hasResettableWeights(proto: FigProto): boolean {
  if (proto.bones.some((bone) => (bone.wtR ?? 0) > 0)) return true;
  return proto.parts.some((part) => (part.binds?.length ?? 0) > 0 && !isRigidWeights(part));
}


