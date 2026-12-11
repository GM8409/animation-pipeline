// B3c · 一次编辑 = patch → 校验 → 落盘 → 用写回的那份更新内存
//
// 为什么不在坞里直接 `postDoc`：坞手里只有"一条 `bid` 和两个数"，它没有整份 clip，
// 也不该知道文件叫什么。这一层拿的是"哪份文件 + 哪个 bid + 改什么"，出去的是新 clip。
// 一条链路只有这一处把"用户改了数"变成"文件变了"。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { ClipSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten } from './last-write.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { addInstance, patchBehavior, removeInstance, setPose, shiftInstances } from './patch.ts';
import type { MoveDelta, NewInstance, BehaviorPatch, PoseSet } from './patch.ts';
import { groupSelection, pruneGroups, ungroupSelection } from './patch-groups.ts';
import { bindInstances } from './patch-bind.ts';

export interface CommitResult {
  readonly clip: Clip;
  /** 两次 HTTP 之间最关键的那段（patch + 校验 + 写盘）花的时间。 */
  readonly ms: number;
  /** 写完之后这份文件的 hash：下一次编辑的 `base`，别处改过就会 409（B7h）。 */
  readonly hash: string;
}

/**
 * `base` 是这份文件的"我读到的是哪一版"。给了就开乐观锁：writer 发现磁盘变了会 409，
 * 而不是把别人的改动悄悄盖掉；不给 = 无条件覆盖（老调用点与"我知道我在干什么"的场景）。
 */
export async function commitBehavior(
  target: WriterTarget,
  file: string,
  clip: Clip,
  bid: string,
  patch: BehaviorPatch,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, patchBehavior(clip, bid, patch), base);
}

/**
 * 平移实例并落盘（B6b）。`ids` 一次给全：拖动一次 = 一条 `/op`，
 * 撤销一次就回到拖动前，不会出现"退了一半"。
 */
export async function commitInstance(
  target: WriterTarget,
  file: string,
  clip: Clip,
  ids: readonly string[],
  delta: MoveDelta,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, shiftInstances(clip, ids, delta), base);
}

/** 造一个实例（B6c）：一条 `appear` 行为，落一条 `/op`。 */
export async function commitCreate(
  target: WriterTarget,
  file: string,
  clip: Clip,
  instance: NewInstance,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, addInstance(clip, instance), base);
}

/** 删一个实例（B6c）：它的全部行为一起删；组里剩不到两个人就自动解散（draw 的 prune）。 */
export async function commitRemove(
  target: WriterTarget,
  file: string,
  clip: Clip,
  id: string,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, pruneGroups(removeInstance(clip, id)), base);
}

/** 拖骨写姿态（B7e）：改块或加块都在 `setPose` 里判，这里只负责写盘。 */
export async function commitPose(
  target: WriterTarget,
  file: string,
  clip: Clip,
  pose: PoseSet,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, setPose(clip, pose), base);
}

/** 唯一的写盘出口：patch 完之后只走这一条，免得两个入口各自漂。 */
async function commitClip(target: WriterTarget, file: string, next: Clip, base?: string): Promise<CommitResult> {
  const posted = await postDoc(target, file, next, base);
  markWritten(file);
  // 写回的是后端校验过的那份；不用本地 `next`——两者一旦不同（比如后端按 schema 做了归一），
  // 内存里就会留一份"看起来刚写过"的假文档。
  const checked = validate<Clip>(ClipSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { clip: checked.data, ms: posted.ms, hash: posted.hash };
}

/** 改原型（B7j）：骨长 / 加子骨都落这里，写回的那份照样过 schema 再进内存。 */
export interface ProtoResult {
  readonly proto: Prototype;
  readonly ms: number;
  readonly hash: string;
}

export async function commitProto(
  target: WriterTarget,
  file: string,
  proto: Prototype,
  base?: string,
): Promise<ProtoResult> {
  const posted = await postDoc(target, file, proto, base);
  markWritten(file);
  const checked = validate<Prototype>(PrototypeSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { proto: checked.data, ms: posted.ms, hash: posted.hash };
}

/**
 * 绑定 / 解绑（B8c2）：把一整组实例挂到同一根骨上，落一条 `/op`。
 *
 * `bones` 空数组 = 解绑。绑定只改 `appear.params.binds`（B8b 的落点），不动姿态与几何——
 * 那是 `commitPose` 的事（draw 里绑定与摆姿态也是两条路）。
 */
export async function commitBind(
  target: WriterTarget,
  file: string,
  clip: Clip,
  ids: readonly string[],
  bones: readonly string[],
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, bindInstances(clip, ids, bones), base);
}

/**
 * 建组 / 解组（B8c0）：两条都只改 clip 的 `groups` 表，落一条 `/op`。
 *
 * 为什么合在一个函数里：它们对写盘的要求一模一样（整份 clip 过 schema、带回 hash），
 * 分成两个只会让"哪个才是写盘出口"多一处。语义差别在 `patch-groups.ts` 里。
 */
export async function commitGroup(
  target: WriterTarget,
  file: string,
  clip: Clip,
  ids: readonly string[],
  mode: 'group' | 'ungroup',
  base?: string,
): Promise<CommitResult> {
  const next = mode === 'group' ? groupSelection(clip, ids) : ungroupSelection(clip, ids);
  return await commitClip(target, file, next, base);
}
