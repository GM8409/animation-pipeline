// B3c · 一次编辑 = patch → 校验 → 落盘 → 用写回的那份更新内存
//
// 为什么不在坞里直接 `postDoc`：坞手里只有"一条 `bid` 和两个数"，它没有整份 clip，
// 也不该知道文件叫什么。这一层拿的是"哪份文件 + 哪个 bid + 改什么"，出去的是新 clip。
// 一条链路只有这一处把"用户改了数"变成"文件变了"。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { ClipSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten, markWrittenGroup } from './last-write.ts';
import { beginBatch, endBatch } from './history.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { addInstance, clearPose, patchBehavior, removeInstance, setPose, shiftInstances, transformInstance } from './patch.ts';
import { addBehavior } from './patch-add.ts';
import type { InstanceTransform, MoveDelta, NewInstance, BehaviorPatch, PoseSet } from './patch.ts';
import type { NewBehavior } from './patch-add.ts';
import { groupSelection, pruneGroups, ungroupSelection } from './patch-groups.ts';
import { dropBoneTracks } from './patch-bind.ts';
import { commitProto } from './commit-proto.ts';
import type { ProtoResult } from './commit-proto.ts';
import { editBoneOf } from '../../runtime/bones.ts';

export type { CommitResult } from './commit-clip.ts';
import { commitClip } from './commit-clip.ts';
import type { CommitResult } from './commit-clip.ts';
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
  return await commitClip(target, file, patchBehavior(clip, bid, patch), base, clip);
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
  return await commitClip(target, file, shiftInstances(clip, ids, delta), base, clip);
}

/** 改实例基础变换（画布拖 bbox / 拖四角）：改 appear 的 x / y / scale，落一次盘。 */
export async function commitTransform(
  target: WriterTarget,
  file: string,
  clip: Clip,
  id: string,
  next: InstanceTransform,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, transformInstance(clip, id, next), base, clip);
}

/** 造一个实例（B6c）：一条 `appear` 行为，落一条 `/op`。 */
export async function commitCreate(
  target: WriterTarget,
  file: string,
  clip: Clip,
  instance: NewInstance,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, addInstance(clip, instance), base, clip);
}


/** 删一个实例（B6c）：它的全部行为一起删；组里剩不到两个人就自动解散（draw 的 prune）。 */
export async function commitRemove(
  target: WriterTarget,
  file: string,
  clip: Clip,
  id: string,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, pruneGroups(removeInstance(clip, id)), base, clip);
}

/** 拖骨写姿态（B7e）：改块或加块都在 `setPose` 里判，这里只负责写盘。 */
export async function commitPose(
  target: WriterTarget,
  file: string,
  clip: Clip,
  pose: PoseSet,
  base?: string,
): Promise<CommitResult> {
  return await commitClip(target, file, setPose(clip, pose), base, clip);
}

/**
 * 复位姿态（F7）：删掉这一段的全部 `pose:<骨>` 块，一次 `/op`、撤销一次全回来。
 * 一块都没有就不写（调用方拿到 `removed: 0`），别刷空 `/op`。
 */
export async function commitClearPose(
  target: WriterTarget,
  file: string,
  clip: Clip,
  base?: string,
): Promise<{ readonly removed: number; readonly written: CommitResult | null }> {
  const cleared = clearPose(clip);
  if (cleared.removed === 0) return { removed: 0, written: null };
  return { removed: cleared.removed, written: await commitClip(target, file, cleared.clip, base, clip) };
}
/** 改原型（B7j）：已挪到 `commit-proto.ts`（B8d4 拆的，见那个文件的头注释）。 */

/**
 * 删骨（B8d4，draw 的 `deleteBone`）：**先扫全段**清姿态轨道，再改原型。
 *
 * 顺序是安全性的全部：clip 里少一条轨道只等于少摆一次姿态（渲染照常），
 * 反过来先删骨就有一瞬 clip 引用了不存在的骨——那是最难查的一种崩。
 *
 * 为什么还要扫全段（B8e，2026-12-12）：原型是跨段共享的，`pose:<骨>` 轨道散在各段里。
 * draw 的 `deleteBone` 遍历 `project.layers` 全表；只清一段的话，别的段会留一条指向空气的
 * 轨道，`buildStage` 抛错、整份工程建不出舞台。
 *
 * 2026-12-12 起这里**只有**轨道这一件事：绑在骨上的部件是原型自己的事实（`part.bone`），
 * 由 `deleteBoneOf` 在同一份 proto.json 里解绑，不再是"跨文件的一次编辑"。
 */
export interface DropBoneClip {
  readonly file: string;
  readonly clip: Clip;
  readonly base?: string;
}

export interface DropBoneResult {
  /** 真正被写过的段（没引用这根骨的段不写），每条带文件名。 */
  readonly clips: readonly (CommitResult & { readonly file: string })[];
  readonly proto: ProtoResult;
  readonly tracks: number;
}

export async function commitDropBone(
  target: WriterTarget,
  protoFile: string,
  proto: Prototype,
  bone: string,
  clips: readonly DropBoneClip[],
  bases: { readonly proto?: string },
): Promise<DropBoneResult> {
  // 先算原型：`editBoneOf` 会在这里就抛"还有子骨"，此时一个字节都还没写——
  // 拒绝的理由必须是干净的，不能先动了 clip 再说不行。
  const next = editBoneOf(proto, { k: 'delete', bone });
  if (next === null) throw new Error('这个原型不是 fig：没有骨可删');

  const written: string[] = [];
  const results: (CommitResult & { readonly file: string })[] = [];
  let tracks = 0;
  // 批：这一次编辑写的若干份要记成撤销栈里的**一步**（撤一次三份一起回）。
  beginBatch();
  try {
    for (const item of clips) {
      const dropped = dropBoneTracks(item.clip, bone);
      if (dropped.clip === item.clip) continue; // 这一段没引用：不写，别刷空 `/op`
      const result = await commitClip(target, item.file, dropped.clip, item.base, item.clip);
      written.push(item.file);
      tracks += dropped.tracks;
      results.push({ ...result, file: item.file });
    }
    const nextProto = await commitProto(target, protoFile, next.proto, bases.proto, proto);
    written.push(protoFile);
    // 一次编辑写了几份：撤销要把它们当一次（`undoLast` 按反序回）。
    markWrittenGroup(written);
    endBatch(target.root);
    return { clips: results, proto: nextProto, tracks };
  } catch (error) {
    // 已经写下去的那几份也要能整体回退，否则"删一半"会停在没人说得清的状态。
    markWrittenGroup(written);
    endBatch(target.root);
    const tail = written.length === 0 ? '' : `（已改 ${written.join('、')}，点撤销可整体回退）`;
    throw new Error(`${error instanceof Error ? error.message : String(error)}${tail}`);
  }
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
  return await commitClip(target, file, next, base, clip);
}
