// 剪辑页悬浮坞列（照绘画台 `.docks`：absolute 贴画布右侧，一块块往下堆）。
//
// 2026-12-17：右侧整栏关掉，画布铺满右侧整块；属性 / 姿态通道两节改成浮在画布上的 dock。
import { clipAt, frameAt } from '@runtime/render.ts';
import { boneTreeOf } from '@runtime/bones.ts';
import { findProto } from '@host/lookup.ts';
import { dispatchSession } from '@app/commands.ts';
import type { Shell } from '@app/hooks/useShell.ts';
import { PropsDock } from '@app/docks/PropsDock.tsx';
import { PoseDock } from '@app/docks/PoseDock.tsx';
import { useAddBlock } from '@app/hooks/useAddBlock.ts';
import { useSubEdit } from '@app/hooks/useSubEdit.ts';
import { subCallbacks } from '@app/docks/sub-callbacks.ts';
import { useStatus } from '@app/status.ts';

export interface ClipDocksProps {
  readonly shell: Shell;
  readonly onSelectBid: (bid: string | null) => void;
}

export function ClipDocks({ shell, onSelectBid }: ClipDocksProps) {
  const { state, stage, t, selectedId, bid, edits, poses } = shell;
  const status = useStatus();
  const at = stage === null ? 0 : clipAt(stage, t).local;
  const clip = stage === null ? null : clipAt(stage, t).clip;
  const clipStart = t - at;
  const subEdit = useSubEdit(clipStart);
  const subs = subCallbacks(clip, subEdit);
  const picked = selectedId === null || stage === null ? undefined : frameAt(stage, t).instances.find((item) => item.id === selectedId);
  const found = picked === undefined || state.scene === null ? null : findProto(state.scene, picked.proto);
  const bones = found !== null && found.proto.engine === 'fig' ? boneTreeOf(found.proto) : [];
  const onAdd = useAddBlock(clip, at, picked, edits.add, clipStart);

  return (
    <div className="docks clip-docks" data-testid="docks">
      <PropsDock
        clip={clip}
        instanceId={selectedId}
        bid={bid}
        onSelectBid={onSelectBid}
        onEdit={edits.edit}
        onAdd={onAdd}
        onRemove={(next) => {
          if (clip !== null) void edits.remove(clip.id, next);
        }}
        onDelete={shell.instances.remove}
        status={status}
        onSubPatch={subs.onSubPatch}
        onSubRemove={subs.onSubRemove}
        at={at}
      />
      <PoseDock
        clip={clip}
        instanceId={selectedId}
        proto={found?.proto ?? null}
        bones={bones}
        at={at}
        onPose={poses.pose}
        onClearPose={(clipId) => void edits.clearPose(clipId)}
        onSelectBid={onSelectBid}
        onSeekLocal={(local) => dispatchSession({ k: 'seek', t: clipStart + local })}
        status={poses.status}
      />
    </div>
  );
}