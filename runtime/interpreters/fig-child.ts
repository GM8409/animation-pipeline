// 建子骨 / 改骨长（P1 ⑦：从 fig.ts 切出，那段内联逻辑把主文件顶到 400 行）。
//
// 两件事共享同一条规矩：**只有刚好接在旧末端上的直接子骨跟着走**，挂在骨中间的骨不动
// （它不是"接着长出来"的，跟着动就是把整只臂拽变形）。判据是局部坐标 x ≈ 父骨长、y ≈ 0，
// 与 draw 的 `syncConnectedChildren`（`rig/bone.js:230-241`）同源：容差 5e-4、回写走 round4；
// 容差只给 1e-6 时，整树缩放后父骨长与子骨 x 各 round 一次差个尾数，子骨就会被判成"没接上"而掉队。
// 与 `dragTipOf` 里那段也是同一条。
import type { FigProto } from '../../contract/schema/fig.ts';
import round4 from '../round.ts';

/** «接在末端» 的判据容差：与 draw `syncConnectedChildren` 的 5e-4 一致。 */
export const CONNECTED_EPS = 5e-4;

/** 默认子骨长（原型单位）。太短看不见、太长会盖住整只臂，60 是手给的一个顺手值。 */
const NEW_BONE_LEN = 60;

/** 画布新工程里手画的形状很小（空画布 fit 出来的坐标常在 0.1～1）；骨长跟着内容缩，别一上来就 60 倍长。 */
const TINY_SPAN = 5;

function spanOf(proto: FigProto): number {
  let span = 0;
  for (const part of proto.parts) span = Math.max(span, part.box.w, part.box.h);
  return span;
}

/** 空骨架加根骨时的默认长度：小内容按内容尺寸给，老的大坐标素材仍用 60。 */
export function defaultRootLenOf(proto: FigProto): number {
  const span = spanOf(proto);
  if (proto.bones.length === 0 && span > 0 && span < TINY_SPAN) return round4(Math.max(0.01, span * 0.6));
  return NEW_BONE_LEN;
}

/** 加子骨的默认长度：细链沿父骨给同长度，老素材仍用 60。 */
export function defaultChildLenOf(proto: FigProto, parentId: string): number {
  const parent = proto.bones.find((bone) => bone.id === parentId);
  if (proto.bones.length <= 2 && parent !== undefined && parent.len > 0 && parent.len < TINY_SPAN) {
    return round4(parent.len);
  }
  return NEW_BONE_LEN;
}

/** 找下一个没被占用的 `boneN`：不猜用户想要什么名字，也不复用已删的 id（旧姿态块会跟错骨）。 */
function freshBoneId(proto: FigProto, taken: ReadonlySet<string>): string {
  for (let n = proto.bones.length + 1; ; n += 1) {
    const id = `bone${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * 父骨子树在数组里的最后一位。
 *
 * 为什么要算它：`assertFig` 要求**父必须排在子前面**。新骨直接 push 到末尾虽然也合法，
 * 但"树"从此是断的——侧栏按数组顺序缩进，`upper` 的子会排在 `fore` 的孙后面，读起来像另一只。
 */
function lastOfSubtree(bones: readonly { id: string; parent: string | null }[], start: number): number {
  const inside = new Set([bones[start]!.id]);
  let last = start;
  bones.forEach((bone, index) => {
    if (index <= start) return;
    if (bone.parent !== null && inside.has(bone.parent)) {
      inside.add(bone.id);
      last = index;
    }
  });
  return last;
}

/** 改骨长：照旧末端的子骨跟着挪到新末端。 */
export function setLenOf(proto: FigProto, boneId: string, len: number): { proto: FigProto; bone: string } {
  const index = proto.bones.findIndex((bone) => bone.id === boneId);
  if (index < 0) throw new Error(`原型里没有骨 "${boneId}"`);
  if (!Number.isFinite(len) || len < 0) throw new Error(`骨长必须是有限非负数，收到 ${len}`);
  const old = proto.bones[index]!;
  const bones = proto.bones.map((bone, i) => {
    if (i === index) return { ...bone, len };
    if (bone.parent === old.id && Math.abs(bone.x - old.len) < CONNECTED_EPS && Math.abs(bone.y) < CONNECTED_EPS) {
      return { ...bone, x: round4(len), y: 0 };
    }
    return bone;
  });
  return { proto: { ...proto, bones }, bone: boneId };
}

/** 建一根子骨：静息位置 = 父的末端（局部坐标 `x: 父骨长, y: 0`），插在父子树之后。 */
export function addChildOf(proto: FigProto, parentId: string, len?: number): { proto: FigProto; bone: string } {
  const parentIndex = proto.bones.findIndex((bone) => bone.id === parentId);
  if (parentIndex < 0) throw new Error(`原型里没有骨 "${parentId}"`);
  const id = freshBoneId(proto, new Set(proto.bones.map((bone) => bone.id)));
  const nextLen = len ?? defaultChildLenOf(proto, parentId);
  const born = { id, parent: parentId, x: proto.bones[parentIndex]!.len, y: 0, ang: 0, len: nextLen };
  const at = lastOfSubtree(proto.bones, parentIndex) + 1;
  const bones = [...proto.bones.slice(0, at), born, ...proto.bones.slice(at)];
  return { proto: { ...proto, bones }, bone: id };
}
