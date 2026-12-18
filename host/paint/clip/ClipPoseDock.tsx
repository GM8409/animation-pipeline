// 剪辑区右坞 · 姿态通道：把旧剪辑页的 `PoseDock`（`PoseChannels`）挂进绘画台坞列。
//
// 数据全从共享 store 现取：播放头 `timelineStore.t`（换算段内时刻）、当前实例此刻的 proto（走 `frameAt(t, edit)`）、
// 写姿态走 `usePoseEdit`（旧链路：覆盖此刻已有块 / 没有就新建一块）。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Stage } from '../../../runtime/render.ts';
import { frameAt } from '../../../runtime/render.ts';
import { boneTreeOf } from '../../../runtime/bones.ts';
import { sceneStore } from '../../scene-store.ts';
import { useSnap } from '../../store/useSnap.ts';
import { findProto } from '../../lookup.ts';
import { PoseDock } from '../../app/docks/PoseDock.tsx';
import { usePoseEdit } from '../../app/hooks/usePoseEdit.ts';
import { useEditClip } from '../../app/hooks/useEditClip.ts';
import { timelineStore } from '../../app/state.ts';
import { dispatchSession } from '../../app/commands.ts';
import { spansOf } from './timeline-model.ts';

const NO_CLIPS: readonly Clip[] = [];

export function ClipPoseDock({ clip, instanceId, stage }: {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly stage: Stage | null;
}) {
  const t = useSnap(timelineStore, (snapshot) => snapshot.t);
  const scene = useSnap(sceneStore, (snapshot) => snapshot.scene);
  const poses = usePoseEdit();
  const edits = useEditClip();
  const clips = scene?.clips ?? NO_CLIPS;
  const clipStart = clip === null ? 0 : (spansOf(clips).find((span) => span.id === clip.id)?.start ?? 0);
  const local = clip === null ? 0 : Math.min(Math.max(t - clipStart, 0), clip.duration);
  let kind: string | null = null;
  if (stage !== null && instanceId !== null) {
    try {
      kind = frameAt(stage, t, { edit: true }).instances.find((item) => item.id === instanceId)?.proto ?? null;
    } catch {
      kind = null;
    }
  }
  const found = scene !== null && kind !== null ? findProto(scene, kind) : null;
  const proto = found?.proto ?? null;
  const bones = proto !== null && proto.engine === 'fig' ? boneTreeOf(proto) : [];
  return (
    <PoseDock
      clip={clip}
      instanceId={instanceId}
      proto={proto}
      bones={bones}
      at={local}
      onPose={poses.pose}
      onClearPose={(id) => {
        void edits.clearPose(id);
      }}
      onSelectBid={(next) => dispatchSession({ k: 'select.bid', bid: next })}
      onSeekLocal={(next) => dispatchSession({ k: 'seek', t: clipStart + next })}
      status={poses.status}
    />
  );
}