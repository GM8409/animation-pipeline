// 创建的“待定实例”：拖完 / 点完先只在宿主里画，完成才落盘，取消就丢。
//
// draw 的创建是事务：`已在画布上生成「矩形 2」`、选项实时作用于它、`完成` 提交、
// `取消` 删除。这里不把待定实例写进 `proto.json`，避免取消在撤销栈里留一条空记录。
import type { Box } from '../../../contract/types.ts';
import type { FigProto } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { partFromDrag, partFromPoints } from './paint-create.ts';
import { normalizedLayersOf } from '../../../runtime/interpreters/layers.ts';
import { paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { reboxPart } from '../../../runtime/interpreters/fig-part-box.ts';
import { rotatePartOf } from '../../../runtime/interpreters/fig-part-rotate.ts';
import { scalePartOf } from '../../../runtime/interpreters/fig-part-scale.ts';
import { remapTextureRect } from '../../../runtime/interpreters/fig-texture.ts';
import { partPointsOf, partTextureOf } from '../../../runtime/interpreters/part-kind.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from './paint-create.ts';

type Part = Extract<Prototype, { engine: 'fig' }>['parts'][number];

export type CreateSource =
  | { readonly tool: 'rect' | 'circle'; readonly a: readonly [number, number]; readonly b: readonly [number, number] }
  | { readonly tool: 'line' | 'poly'; readonly points: readonly (readonly [number, number])[] };

export interface PendingCreate {
  readonly id: string;
  readonly material: string;
  readonly bone: string | null;
  /** 待定实例将落进的层；空 = 默认层。 */
  readonly layer?: string;
  readonly part: NewShapePart;
  readonly source: CreateSource;
}

export function nextPartIdOf(takenIds: readonly string[]): string {
  const taken = new Set(takenIds);
  for (let n = 1; ; n += 1) {
    const id = `part${n}`;
    if (!taken.has(id)) return id;
  }
}

/** 按前缀编号（draw `nextName`）：已有两块「矩形」时，下一块叫「矩形 3」。 */
function nextNameOf(parts: readonly { readonly name?: string }[], prefix: string): string {
  let n = 1;
  for (const part of parts) {
    if (part.name !== undefined && part.name.indexOf(prefix) === 0) n += 1;
  }
  return `${prefix} ${n}`;
}

/** 待定实例当成普通 Part 交给画布 / 侧栏；`id` 由创建时分配。 */
function partOfPending(pending: PendingCreate): Part {
  const { part } = pending;
  return {
    id: pending.id,
    ...(pending.layer === undefined ? {} : { layer: pending.layer }),
    ...(part.name === undefined ? {} : { name: part.name }),
    box: part.box,
    ...(pending.bone === null ? {} : { bone: pending.bone }),
    ...(part.rot === undefined ? {} : { rot: part.rot }),
    ...(part.pivot === undefined ? {} : { pivot: [part.pivot[0], part.pivot[1]] as [number, number] }),
    paint: {
      type: 'shape',
      ...(part.points === undefined ? {} : { points: part.points.map(([x, y]) => [x, y] as [number, number]) }),
      ...(part.faces === undefined ? {} : { faces: part.faces.map((face) => ({ loop: [...face.loop] })) }),
      ...(part.wires === undefined ? {} : { wires: part.wires.map(([a, b]) => [a, b] as [number, number]) }),
      ...(part.fill === null || part.fill === undefined ? {} : { fill: part.fill }),
      ...(part.stroke === null || part.stroke === undefined ? {} : { stroke: part.stroke }),
      ...(part.tension === undefined ? {} : { tension: part.tension }),
      ...(part.texture === undefined ? {} : { texture: { ...part.texture, rect: { ...part.texture.rect } } }),
    },
  };
}

/** 把待定实例合进当前原型（只在宿主里，不写盘）。 */
export function withPendingPart(proto: Prototype, pending: PendingCreate | null): Prototype {
  if (pending === null || proto.engine !== 'fig') return proto;
  const base = normalizedLayersOf(proto);
  // 提交在途：写盘已回填原型、pending 还没清掉时同一 id 已在 parts 里，不能再叠一份（否则列表 key 重复、画两遍）
  if (base.parts.some((item) => item.id === pending.id)) return proto;
  const layerId = paintLayerIdOf(proto, pending.layer) ?? base.layers[0]!.id;
  return { ...proto, layers: base.layers, parts: [...base.parts, { ...partOfPending(pending), layer: layerId }] };
}

function boxMapOf(oldBox: Box, newBox: Box): (point: readonly [number, number]) => readonly [number, number] {
  const sx = oldBox.w === 0 ? 1 : newBox.w / oldBox.w;
  const sy = oldBox.h === 0 ? 1 : newBox.h / oldBox.h;
  return ([x, y]) => [newBox.x + (x - oldBox.x) * sx, newBox.y + (y - oldBox.y) * sy];
}

function mapSource(source: CreateSource, map: (point: readonly [number, number]) => readonly [number, number]): CreateSource {
  if ('points' in source) return { ...source, points: source.points.map(map) };
  return { ...source, a: map(source.a), b: map(source.b) };
}

function pendingProtoOf(pending: PendingCreate): FigProto {
  return { kind: 'pending', engine: 'fig', bones: [], layers: [{ id: pending.layer ?? 'layer1' }], parts: [partOfPending(pending)] };
}

function withTransformedPart(pending: PendingCreate, part: Part): PendingCreate {
  const paint = part.paint;
  const points = partPointsOf(part)?.map(([x, y]) => [x, y] as const) ?? pending.part.points;
  const texture = partTextureOf(part) ?? pending.part.texture;
  return {
    ...pending,
    part: {
      box: part.box,
      ...(pending.part.name === undefined ? {} : { name: pending.part.name }),
      ...(points === undefined ? {} : { points }),
      ...(pending.part.faces === undefined ? {} : { faces: pending.part.faces }),
      ...(pending.part.wires === undefined ? {} : { wires: pending.part.wires }),
      ...(pending.part.fill === undefined ? {} : { fill: pending.part.fill }),
      ...(pending.part.stroke === undefined ? {} : { stroke: pending.part.stroke }),
      ...(pending.part.tension === undefined ? {} : { tension: pending.part.tension }),
      ...(texture === undefined ? {} : { texture }),
      ...(part.rot === undefined ? {} : { rot: part.rot }),
      ...(part.pivot === undefined ? {} : { pivot: [part.pivot[0], part.pivot[1]] as const }),
    },
  };
}

/** 选项改了：用同一组原始点重算待定实例；名字、转动与 id 保持。 */
export function rebuildPending(pending: PendingCreate, opts: CreateOptions): PendingCreate {
  const source = pending.source;
  const made = 'points' in source
    ? partFromPoints(source.tool, source.points, opts)
    : partFromDrag(source.tool, source.a, source.b, opts);
  if (made === null) return pending;
  const map = boxMapOf(pending.part.box, made.box);
  const texture = pending.part.texture === undefined
    ? undefined
    : remapTextureRect(pending.part.texture, pending.part.box, made.box);
  return {
    ...pending,
    part: {
      ...made,
      ...(texture === undefined ? {} : { texture }),
      ...(pending.part.rot === undefined ? {} : { rot: pending.part.rot }),
      ...(pending.part.pivot === undefined ? {} : { pivot: map(pending.part.pivot) }),
      name: pending.part.name,
    },
  };
}

/** 待定件在「完成」前改盒（画布拖动 / 缩放柄 / 实例面板）：几何与原始源一起重映射，不写盘。 */
export function reboxPending(pending: PendingCreate, box: Box): PendingCreate {
  if (!(box.w > 0) || !(box.h > 0)) return pending;
  const old = pending.part.box;
  const moved = reboxPart(partOfPending(pending), box);
  return { ...withTransformedPart(pending, moved), source: mapSource(pending.source, boxMapOf(old, box)) };
}

/** 待定件在「完成」前旋转：复用 runtime 的刚性自转，保留到点「完成」时一起落盘。 */
export function rotatePending(pending: PendingCreate, deg: number, origin: readonly [number, number]): PendingCreate {
  const next = rotatePartOf(pendingProtoOf(pending), pending.id, deg, origin).parts[0];
  if (next === undefined) return pending;
  const dx = next.box.x - pending.part.box.x;
  const dy = next.box.y - pending.part.box.y;
  return { ...withTransformedPart(pending, next), source: mapSource(pending.source, ([x, y]) => [x + dx, y + dy]) };
}

/** 待定件在「完成」前整组缩放：复用 runtime 的等比缩放。 */
export function scalePending(pending: PendingCreate, factor: number, origin: readonly [number, number]): PendingCreate {
  const next = scalePartOf(pendingProtoOf(pending), pending.id, factor, origin).parts[0];
  if (next === undefined) return pending;
  return { ...withTransformedPart(pending, next), source: mapSource(pending.source, boxMapOf(pending.part.box, next.box)) };
}

interface PendingBox { readonly id: string; readonly box: Box }
interface PendingRotate { readonly part: string; readonly deg: number; readonly origin: readonly [number, number] }
interface PendingScale { readonly part: string; readonly factor: number; readonly origin: readonly [number, number] }
interface PendingActionLike {
  readonly onBox: (part: string, box: Box) => void;
  readonly onBoxes: (items: readonly PendingBox[]) => Promise<boolean>;
  readonly onRotates: (edits: readonly PendingRotate[]) => Promise<boolean>;
  readonly onScales: (edits: readonly PendingScale[]) => Promise<boolean>;
}

export interface PendingTransformHooks {
  readonly rebox: (id: string, box: Box) => boolean;
  readonly rotate: (id: string, deg: number, origin: readonly [number, number]) => boolean;
  readonly scale: (id: string, factor: number, origin: readonly [number, number]) => boolean;
}

/** 把画布 / 面板的盒、旋转、缩放入口接到待定件上：命中待定 id 就改本地草稿，其余照旧写盘。 */
export function withPendingActions<A extends PendingActionLike>(
  base: A,
  pending: PendingCreate | null,
  hooks: PendingTransformHooks,
): A {
  if (pending === null) return base;
  const id = pending.id;
  return {
    ...base,
    onBox: (part: string, box: Box) => {
      if (part === id) { hooks.rebox(id, box); return; }
      base.onBox(part, box);
    },
    onBoxes: (items: readonly PendingBox[]) => {
      const mine = items.filter((item) => item.id === id);
      const rest = items.filter((item) => item.id !== id);
      for (const item of mine) hooks.rebox(id, item.box);
      if (rest.length === 0) return Promise.resolve(mine.length > 0);
      return base.onBoxes(rest);
    },
    onRotates: (edits: readonly PendingRotate[]) => {
      const mine = edits.filter((edit) => edit.part === id);
      const rest = edits.filter((edit) => edit.part !== id);
      for (const edit of mine) hooks.rotate(id, edit.deg, edit.origin);
      if (rest.length === 0) return Promise.resolve(mine.length > 0);
      return base.onRotates(rest);
    },
    onScales: (edits: readonly PendingScale[]) => {
      const mine = edits.filter((edit) => edit.part === id);
      const rest = edits.filter((edit) => edit.part !== id);
      for (const edit of mine) hooks.scale(id, edit.factor, edit.origin);
      if (rest.length === 0) return Promise.resolve(mine.length > 0);
      return base.onScales(rest);
    },
  } as A;
}

/** 新部件名：用类型前缀，不拿“工程部件总数”冒充同类序号。 */
export function nameNewPart(part: NewShapePart, parts: readonly { readonly name?: string }[]): NewShapePart {
  return part.name === undefined ? part : { ...part, name: nextNameOf(parts, part.name) };
}

export type { PaintCreateTool };
