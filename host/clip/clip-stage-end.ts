// 剪辑画布手势松手/取消时的纯决策：回滚预览、提交写盘与自动落帧提示文案；ClipStage 只负责执行。
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { CameraPending } from './clip-camera.ts';
import type { PendingPose } from './clip-pose.ts';
import type { TransformKind } from './clip-transform.ts';

const POSE_NOTE: Record<TransformKind, string> = { move: '移动', scale: '缩放', rotate: '旋转' };

export interface StageEndDecision {
  readonly revertClip?: ClipCore;
  readonly revertScenePending?: PendingPose | null;
  readonly revertCameraPending?: CameraPending | null;
  readonly commit?: { readonly clip: ClipCore; readonly note: string };
  readonly selectKeyT?: number;
  readonly selectCameraKeyT?: number;
}

export interface PoseEndInput {
  readonly mode: TransformKind;
  readonly instanceId: string;
  readonly localT: number;
  readonly hasKey: boolean;
  readonly autoKey: boolean;
  readonly staticPlacement: boolean;
  readonly baseClip: ClipCore;
  readonly last: ClipCore | null;
}

/** 拖选中实例松手：取消回滚预览；静态改基础姿态提交；已有关键帧或自动落帧提交并选中该帧。 */
export function poseEndDecisionOf(input: PoseEndInput, cancelled: boolean): StageEndDecision {
  if (cancelled) return input.last !== null ? { revertClip: input.baseClip } : {};
  if (input.staticPlacement) {
    return input.last !== null
      ? { commit: { clip: input.last, note: `${POSE_NOTE[input.mode]} ${input.instanceId}（改基础姿态）` } }
      : {};
  }
  if ((input.hasKey || input.autoKey) && input.last !== null) {
    const prefix = `在 ${input.localT}s ${POSE_NOTE[input.mode]} ${input.instanceId}`;
    return {
      commit: { clip: input.last, note: input.hasKey ? prefix : `${prefix}（自动落帧）` },
      selectKeyT: input.localT,
    };
  }
  return {};
}

export interface BoneEndInput {
  readonly moved: boolean;
  readonly mode: 'fk' | 'ik';
  readonly chain: readonly string[];
  readonly instanceId: string;
  readonly boneId: string;
  readonly localT: number;
  readonly hasKey: boolean;
  readonly autoKey: boolean;
  readonly staticPose: boolean;
  readonly baseClip: ClipCore;
  readonly priorPending: PendingPose | null;
  readonly touchedPending: boolean;
  readonly last: ClipCore | null;
}

/** 拖骨松手：取消优先回滚已提交预览，否则回滚动过的 pending（旧 else-if 顺序保留）。 */
export function boneEndDecisionOf(input: BoneEndInput, cancelled: boolean): StageEndDecision {
  if (cancelled) {
    if (input.last !== null) return { revertClip: input.baseClip };
    if (input.touchedPending) return { revertScenePending: input.priorPending };
    return {};
  }
  if (!input.moved) {
    return input.touchedPending ? { revertScenePending: input.priorPending } : {};
  }
  const what =
    input.mode === 'ik' ? `IK ${input.chain.join(' → ')}` : `转骨 ${input.instanceId} ${input.boneId}`;
  if (input.staticPose && input.last !== null) {
    const note = input.mode === 'ik' ? `IK ${input.instanceId} ${input.chain.join(' → ')}` : what;
    return { commit: { clip: input.last, note } };
  }
  if ((input.hasKey || input.autoKey) && input.last !== null) {
    return {
      commit: { clip: input.last, note: input.hasKey ? `在 ${input.localT}s ${what}` : `在 ${input.localT}s ${what}（自动落帧）` },
      selectKeyT: input.localT,
    };
  }
  return {};
}

export interface CardResizeEndInput {
  readonly moved: boolean;
  readonly instanceId: string;
  readonly baseClip: ClipCore;
  readonly last: ClipCore | null;
}

export function cardResizeEndDecisionOf(input: CardResizeEndInput, cancelled: boolean): StageEndDecision {
  if (cancelled) return input.last !== null ? { revertClip: input.baseClip } : {};
  if (!input.moved || input.last === null) return {};
  const card = input.last.instances.find((item) => item.id === input.instanceId)?.card;
  const sizeNote = card === undefined ? '' : ` → ${Math.round(card.width)}×${Math.round(card.height)}`;
  return { commit: { clip: input.last, note: `拉伸卡片 ${input.instanceId}${sizeNote}` } };
}

export interface CameraEndInput {
  readonly moved: boolean;
  readonly t: number;
  readonly hasKeys: boolean;
  readonly hasKeyAtT: boolean;
  readonly autoKey: boolean;
  readonly baseClip: ClipCore;
  readonly priorPending: CameraPending | null;
  readonly touchedPending: boolean;
  readonly last: ClipCore | null;
}

/** 拖镜头松手：取消同时回滚已提交预览与 pending；未移动只回滚动过的 pending；按静态/当前帧/自动落帧提交。 */
export function cameraEndDecisionOf(input: CameraEndInput, cancelled: boolean): StageEndDecision {
  if (cancelled) {
    const clipRevert = input.last !== null ? { revertClip: input.baseClip } : {};
    const pendingRevert = input.touchedPending ? { revertCameraPending: input.priorPending } : {};
    return { ...clipRevert, ...pendingRevert };
  }
  if (!input.moved) {
    return input.touchedPending ? { revertCameraPending: input.priorPending } : {};
  }
  if (!input.hasKeys && !input.autoKey) {
    return input.last !== null ? { commit: { clip: input.last, note: '移动镜头（静态机位）' } } : {};
  }
  if ((input.hasKeyAtT || input.autoKey) && input.last !== null) {
    return {
      commit: {
        clip: input.last,
        note: input.hasKeyAtT
          ? `在 ${input.t.toFixed(2)}s 移动镜头`
          : `在 ${input.t.toFixed(2)}s 移动镜头（自动落帧）`,
      },
      selectCameraKeyT: input.t,
    };
  }
  return {};
}