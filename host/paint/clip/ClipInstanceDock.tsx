// 剪辑区右坞 · 实例属性：把旧剪辑页的 Inspector 完整搬进绘画台坞列（2026-12-17 补全「加块 / 字幕 / 删块」）。
//
// 检查器与时间轴 / 姿态通道共用 `timelineStore.bid`（选中的块）；播放头时刻读 `timelineStore.t`，
// 换算成当前段内时刻传给检查器（字幕面板的「在播」与加块落点都要它）。
import { useCallback } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Stage } from '../../../runtime/render.ts';
import { frameAt } from '../../../runtime/render.ts';
import { sceneStore } from '../../scene-store.ts';
import { useSnap } from '../../store/useSnap.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { Inspector } from '../../app/docks/Inspector.tsx';
import { subCallbacks } from '../../app/docks/sub-callbacks.ts';
import { useEditClip } from '../../app/hooks/useEditClip.ts';
import { useInstanceEdit } from '../../app/hooks/useInstanceEdit.ts';
import { useAddBlock } from '../../app/hooks/useAddBlock.ts';
import { useSubEdit } from '../../app/hooks/useSubEdit.ts';
import { useStatus } from '../../app/status.ts';
import { timelineStore } from '../../app/state.ts';
import { dispatchSession } from '../../app/commands.ts';
import { spansOf } from './timeline-model.ts';

const NO_CLIPS: readonly Clip[] = [];

export interface ClipInstanceDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly stage?: Stage | null;
  readonly onClearInstance: () => void;
}

export function ClipInstanceDock({ clip, instanceId, stage = null, onClearInstance }: ClipInstanceDockProps) {
  const edits = useEditClip();
  const instances = useInstanceEdit();
  const subs = useSubEdit();
  const status = useStatus();
  const t = useSnap(timelineStore, (snapshot) => snapshot.t);
  const bid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  const allClips = useSnap(sceneStore, (snapshot) => snapshot.scene?.clips ?? NO_CLIPS);
  const clipStart = clip === null ? 0 : (spansOf(allClips).find((span) => span.id === clip.id)?.start ?? 0);
  const local = clip === null ? 0 : Math.min(Math.max(t - clipStart, 0), clip.duration);
  // 加块要用实例此刻的世界位置与尺寸（`frameAt(t, edit)`：还没登场的实例也按编辑口径给出来）。
  const picked = clip === null || instanceId === null || stage === null
    ? undefined
    : (() => {
        try {
          return frameAt(stage, t, { edit: true }).instances.find((item) => item.id === instanceId);
        } catch {
          return undefined;
        }
      })();
  const onAdd = useAddBlock(clip, local, picked, edits.add, clipStart);
  const sub = subCallbacks(clip, subs);
  const onSelectBid = useCallback((next: string | null) => {
    dispatchSession({ k: 'select.bid', bid: next });
  }, []);

  return (
    <DockFrame id="instance" title="实例属性" page="clip">
      {clip === null ? (
        <Empty>点一份片段：这里显示它的实例属性。</Empty>
      ) : (
        <Inspector
          clip={clip}
          instanceId={instanceId}
          bid={bid}
          onSelectBid={onSelectBid}
          onEdit={(clipId, blockId, patch) => {
            void edits.edit(clipId, blockId, patch);
          }}
          onAdd={onAdd}
          onRemove={(blockId) => {
            void edits.remove(clip.id, blockId);
          }}
          onDelete={(id) => {
            void instances.remove(clip.id, id).then((ok) => {
              if (!ok) return;
              dispatchSession({ k: 'select.bid', bid: null });
              onClearInstance();
            });
          }}
          onSubPatch={sub.onSubPatch}
          onSubRemove={sub.onSubRemove}
          status={status}
          at={local}
        />
      )}
    </DockFrame>
  );
}