// B3c · 一次编辑 = patch → 校验 → 落盘 → 用写回的那份更新内存
//
// 为什么不在坞里直接 `postDoc`：坞手里只有"一条 `bid` 和两个数"，它没有整份 clip，
// 也不该知道文件叫什么。这一层拿的是"哪份文件 + 哪个 bid + 改什么"，出去的是新 clip。
// 一条链路只有这一处把"用户改了数"变成"文件变了"。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { ClipSchema, PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { addInstance, patchBehavior, removeInstance, setPose, shiftInstances } from './patch.ts';
import type { MoveDelta, NewInstance, BehaviorPatch, PoseSet } from './patch.ts';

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

/** 删一个实例（B6c）：它的全部行为一起删，落一条 `/op`。 */
export async function commitRemove(
  target: WriterTarget,
  file: string,
  clip: Clip,
  id: string,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, removeInstance(clip, id), base);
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
  const checked = validate<Prototype>(PrototypeSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { proto: checked.data, ms: posted.ms, hash: posted.hash };
}

/**
 * 按原型 kind 找它的文件与原文（B7j）。
 *
 * `Scene.prototypes` 只有内容、没有路径（`dispatch` 把 `{path,proto}` 摊平了）。路径在
 * `project.prototypes` 里，**两者同序**（`writer/read.mjs` 按那张表逐份读、逐一 push）。
 * 这条不变量只写在这里：多一处"顺序应该一样"的假设，就多一处错位的机会。
 */
export function findProto(
  scene: { clips: readonly Clip[]; prototypes: readonly Prototype[]; project: { prototypes: string[] } },
  kind: string,
): { proto: Prototype; path: string } | null {
  const index = scene.prototypes.findIndex((proto) => proto.kind === kind);
  const path = scene.project.prototypes[index];
  const proto = scene.prototypes[index];
  if (index < 0 || path === undefined || proto === undefined) return null;
  return { proto, path };
}

/** 场景里找 clip 的文件名与内容；找不到就说清楚是哪一个。 */
export function findClip(
  scene: { clips: readonly Clip[]; project: { clips: { clip: string; file: string }[] } },
  clipId: string,
): { clip: Clip; file: string } {
  const clip = scene.clips.find((item) => item.id === clipId);
  const slot = scene.project.clips.find((item) => item.clip === clipId);
  if (clip === undefined || slot === undefined) {
    throw new Error(`工程里没有 clip "${clipId}"：它可能已被删掉，或 project.json 的表与磁盘不同步`);
  }
  return { clip, file: slot.file };
}
