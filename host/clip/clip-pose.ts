// 剪辑区「在播放头变换姿态」的语义：没关键帧时只留一份未落帧的预览姿态（PendingPose），
// 点「打关键帧」才把它写进 clip（经由 core-edit 的 writeCorePoseKey）。
//
// 一条纪律（用户口径）：**拖动 / 改数值本身不自动造关键帧**。
//   - 播放头这一局部时刻已经有关键帧 → 改动直接改这一帧（由组件调 writeCorePoseKey）；
//   - 还没有关键帧 → 改动只记在 PendingPose 里（画布/面板都按它显示预览），按钮落帧才写盘；
//   - 换播放头 / 换选中实例 / 换片段 / 任何 clip 提交都会把未落帧的预览作废。
import type { ClipCore, ClipInstance, CoreTransform } from '../../contract/schema/clip-core.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { coreKeyTimes } from '../../contract/core-motion.ts';
import { evaluateCoreInstance } from '../../runtime/core-eval.ts';
import { writeCorePoseKey } from '../app/core-edit.ts';
import { roundT } from './clip-ops.ts';
import { clamp } from './clip-scale.ts';

/** 未写进 clip 的临时姿态：只活在当前播放头 / 当前选中实例上。 */
export interface PendingPose {
  readonly instanceId: string;
  /** 相对出生时刻的局部秒。 */
  readonly localT: number;
  /** 完整的基础变换快照（四通道）。 */
  readonly base: CoreTransform;
  /** 骨角度的局部覆盖（只放改过的骨）。 */
  readonly bones: Readonly<Record<string, number>>;
}

const T_EPS = 1e-6;

/** 播放头在实例存在区间里的局部时刻（相对出生）。 */
export function localTimeOf(instance: ClipInstance, t: number): number {
  return roundT(clamp(t - instance.existence.at, 0, instance.existence.dur));
}

/** 这一局部时刻是否已经有关键帧（所有通道的并集）。 */
export function hasKeyframeAt(instance: ClipInstance, localT: number): boolean {
  return coreKeyTimes(instance).some((key) => Math.abs(key - localT) <= T_EPS);
}

/** 这份预览姿态是否正好属于这个实例 / 这一局部时刻。 */
export function pendingAt(pending: PendingPose | null, instanceId: string, localT: number): PendingPose | null {
  if (pending === null) return null;
  if (pending.instanceId !== instanceId) return null;
  if (Math.abs(pending.localT - localT) > T_EPS) return null;
  return pending;
}

/** 在当前预览（没有就从求值结果起）上改基础变换的若干通道。骨覆盖沿用同一时刻的。 */
export function pendingBaseEdit(
  pending: PendingPose | null,
  instance: ClipInstance,
  localT: number,
  patch: Partial<CoreTransform>,
  fallbackBase: CoreTransform,
): PendingPose {
  const here = pendingAt(pending, instance.id, localT);
  const base: CoreTransform = { ...(here?.base ?? fallbackBase), ...patch };
  return { instanceId: instance.id, localT, base, bones: here?.bones ?? {} };
}

/** 在当前预览（没有就从求值结果起）上改一组骨的角度（FK 单骨 / IK 整链共用）。 */
export function pendingBonesEdit(
  pending: PendingPose | null,
  instance: ClipInstance,
  localT: number,
  patch: Readonly<Record<string, number>>,
  fallbackBase: CoreTransform,
): PendingPose {
  const here = pendingAt(pending, instance.id, localT);
  const bones = { ...(here?.bones ?? {}), ...patch };
  return { instanceId: instance.id, localT, base: here?.base ?? fallbackBase, bones };
}

/** 在当前预览（没有就从求值结果起）上改一根骨的角度。 */
export function pendingBoneEdit(
  pending: PendingPose | null,
  instance: ClipInstance,
  localT: number,
  boneId: string,
  value: number,
  fallbackBase: CoreTransform,
): PendingPose {
  return pendingBonesEdit(pending, instance, localT, { [boneId]: value }, fallbackBase);
}

/**
 * 点「打关键帧」：把当前有效姿态（预览优先、否则按 track 求值）整体写到 localT 这一帧。
 * base 四通道 + 原型声明的全部骨都写进同一个菱形关键帧。
 */
export function pinPoseKey(
  clip: ClipCore,
  instance: ClipInstance,
  proto: Prototype | undefined,
  localT: number,
  pending: PendingPose | null,
): { readonly clip: ClipCore; readonly localT: number } {
  const here = pendingAt(pending, instance.id, localT);
  const state = evaluateCoreInstance(instance, instance.existence.at + localT);
  const base: CoreTransform = here?.base ?? state?.base ?? instance.placement;
  const bonePose: Record<string, number> = {};
  if (proto !== undefined && proto.engine === 'fig') {
    for (const bone of proto.bones) {
      const pendingValue = here?.bones[bone.id];
      bonePose[bone.id] = pendingValue !== undefined ? pendingValue : (state?.pose[bone.id] ?? 0);
    }
  }
  const next = writeCorePoseKey(clip, instance.id, localT, {
    base: { x: base.x, y: base.y, rot: base.rot, scale: base.scale },
    ...(Object.keys(bonePose).length > 0 ? { bones: bonePose } : {}),
  });
  return { clip: next, localT };
}