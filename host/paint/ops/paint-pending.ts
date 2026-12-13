// 创建的“待定实例”：拖完 / 点完先只在宿主里画，完成才落盘，取消就丢。
//
// draw 的创建是事务：`已在画布上生成「矩形 2」`、选项实时作用于它、`完成` 提交、
// `取消` 删除。这里不把待定实例写进 `proto.json`，避免取消在撤销栈里留一条空记录。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { partFromDrag, partFromPoints } from './paint-create.ts';
import { normalizedLayersOf } from '../../../runtime/interpreters/layers.ts';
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
export function nextNameOf(parts: readonly { readonly name?: string }[], prefix: string): string {
  let n = 1;
  for (const part of parts) {
    if (part.name !== undefined && part.name.indexOf(prefix) === 0) n += 1;
  }
  return `${prefix} ${n}`;
}

/** 待定实例当成普通 Part 交给画布 / 侧栏；`id` 由创建时分配。 */
export function partOfPending(pending: PendingCreate): Part {
  const { part } = pending;
  return {
    id: pending.id,
    ...(pending.layer === undefined ? {} : { layer: pending.layer }),
    ...(part.name === undefined ? {} : { name: part.name }),
    box: part.box,
    ...(pending.bone === null ? {} : { bone: pending.bone }),
    paint: {
      type: 'shape',
      ...(part.points === undefined ? {} : { points: part.points.map(([x, y]) => [x, y] as [number, number]) }),
      ...(part.faces === undefined ? {} : { faces: part.faces.map((face) => ({ loop: [...face.loop] })) }),
      ...(part.wires === undefined ? {} : { wires: part.wires.map(([a, b]) => [a, b] as [number, number]) }),
      ...(part.fill === null || part.fill === undefined ? {} : { fill: part.fill }),
      ...(part.stroke === null || part.stroke === undefined ? {} : { stroke: part.stroke }),
      ...(part.tension === undefined ? {} : { tension: part.tension }),
    },
  };
}

/** 把待定实例合进当前原型（只在宿主里，不写盘）。 */
export function withPendingPart(proto: Prototype, pending: PendingCreate | null): Prototype {
  if (pending === null || proto.engine !== 'fig') return proto;
  const base = normalizedLayersOf(proto);
  const layerId = pending.layer !== undefined && base.layers.some((layer) => layer.id === pending.layer)
    ? pending.layer
    : base.layers[0]!.id;
  return { ...proto, layers: base.layers, parts: [...base.parts, { ...partOfPending(pending), layer: layerId }] };
}

/** 选项改了：用同一组原始点重算待定实例；名字与 id 保持。 */
export function rebuildPending(pending: PendingCreate, opts: CreateOptions): PendingCreate {
  const source = pending.source;
  const made = 'points' in source
    ? partFromPoints(source.tool, source.points, opts)
    : partFromDrag(source.tool, source.a, source.b, opts);
  if (made === null) return pending;
  return { ...pending, part: { ...made, name: pending.part.name } };
}

/** 新部件名：用类型前缀，不拿“工程部件总数”冒充同类序号。 */
export function nameNewPart(part: NewShapePart, parts: readonly { readonly name?: string }[]): NewShapePart {
  return part.name === undefined ? part : { ...part, name: nextNameOf(parts, part.name) };
}

export type { PaintCreateTool };
