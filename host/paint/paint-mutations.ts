// 绘画台的写盘动作：把"改哪份素材"补上后交给 `useBoneEdit` / `useBoneDelete`。
// 从 `PaintShell.tsx` 切出来只为压 400 行硬线；只被绘画台用，剪辑页不 import。
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import type { BoneEdit } from '../../runtime/bones.ts';
import type { BoneEditHandle } from '../app/hooks/useBoneEdit.ts';
import type { BoneDeleteHandle } from '../app/hooks/useBoneDelete.ts';
import type { NewShapePart } from './paint-create.ts';

type Found = { readonly proto: Prototype; readonly path: string } | null;

/** 一块部件当前的点数——面内加点会追加到末尾，新索引就是旧点数。 */
export function pointCountOf(found: Found, part: string): number {
  if (found === null || found.proto.engine !== 'fig') return 0;
  const target = found.proto.parts.find((item) => item.id === part);
  return target?.paint.type === 'shape' ? (target.paint.points?.length ?? 0) : 0;
}

/** 矩形工具抬手：生成 id、写 `partAdd`、落盘成功后选中新块；工具不退出（draw 同此）。 */
export function makeAddPart(
  current: string | null,
  found: Found,
  bones: BoneEditHandle,
  setPart: (part: string | null) => void,
): (part: NewShapePart, boneId: string | null) => void {
  return (part, boneId) => {
    if (current === null || found === null || found.proto.engine !== 'fig') return;
    const id = nextPartId(found.proto.parts.map((item) => item.id));
    const named = part.name === undefined ? part : { ...part, name: nextNameOf(found.proto.parts, part.name) };
    void bones.edit(current, { k: 'partAdd', id, bone: boneId, ...named }).then((ok) => {
      if (ok) setPart(id);
    });
  };
}

/** 边多选：普通点选替换，Shift 加减；空白清空。 */
export function nextEdges(
  prev: readonly (readonly [number, number])[],
  edge: readonly [number, number] | null,
  additive: boolean,
): readonly (readonly [number, number])[] {
  if (edge === null) return [];
  if (!additive) return [edge];
  const [a, b] = edge;
  const hit = prev.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (hit < 0) return [...prev, edge];
  return prev.filter((_, i) => i !== hit);
}

/** 写盘动作成一组：四个回调都在做同一件事——把"改哪份素材"补上，再交给 `useBoneEdit`。 */
export function paintActions(current: string | null, bones: BoneEditHandle, boneDrop: BoneDeleteHandle, setBone: (bone: string | null) => void) {
  return {
    onAng: (id: string, ang: number): void => {
      if (current !== null) void bones.edit(current, { k: 'ang', bone: id, ang });
    },
    onBone: (path: string, change: BoneEdit): void => {
      if (current !== null) void bones.edit(current, change);
    },
    onDeleteBone: (id: string): void => {
      if (current === null) return;
      void boneDrop.remove(current, id).then(() => setBone(null));
    },
    onBindPart: (part: string, next: string | null): void => {
      if (current !== null) void bones.edit(current, { k: 'bone', part, bone: next });
    },
    onBox: (part: string, box: Box): void => {
      if (current !== null) void bones.edit(current, { k: 'box', part, box });
    },
    onRadius: (part: string, radius: number): void => {
      if (current !== null) void bones.edit(current, { k: 'radius', part, radius });
    },
    onStyle: (part: string, style: { fill?: string | null; stroke?: string | null; lineWidth?: number | null; tension?: number | null }): void => {
      if (current !== null) void bones.edit(current, { k: 'style', part, ...style });
    },
    onRename: (part: string, name: string | null): void => {
      if (current !== null) void bones.edit(current, { k: 'rename', part, name });
    },
    onDeletePart: (part: string): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'partDelete', part });
    },
    onPoints: (part: string, points: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'points', part, points });
    },
    onAddPoint: (part: string, point: readonly [number, number]): void => {
      if (current !== null) void bones.edit(current, { k: 'pointAdd', part, point });
    },
    onConnect: (part: string, a: number, b: number): void => {
      if (current !== null) void bones.edit(current, { k: 'pointConnect', part, a, b });
    },
    onHoleCut: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'holeCut', part, edges });
    },
    onInsertPoint: (part: string, a: number, b: number, point: readonly [number, number]): void => {
      if (current !== null) void bones.edit(current, { k: 'pointInsert', part, a, b, point });
    },
    onDeletePoint: (part: string, index: number): void => {
      if (current !== null) void bones.edit(current, { k: 'pointDelete', part, index });
    },
    onDeleteEdge: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'edgeDelete', part, edges });
    },
    onDeleteFace: (part: string, faces: readonly number[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceDelete', part, faces });
    },
  };
}

/** 下一个没占用的部件 id：不复用已删 id（旧引用会跟错块），从 1 找最小空号。 */
function nextPartId(ids: readonly string[]): string {
  const taken = new Set(ids);
  for (let n = 1; ; n += 1) {
    const id = `part${n}`;
    if (!taken.has(id)) return id;
  }
}

/** 按前缀编号（draw `nextName`）：工程里已有两个「圆形」时，下一块叫「圆形 3」。 */
function nextNameOf(parts: readonly { readonly name?: string }[], prefix: string): string {
  let n = 1;
  for (const part of parts) {
    if (part.name !== undefined && part.name.indexOf(prefix) === 0) n += 1;
  }
  return `${prefix} ${n}`;
}
