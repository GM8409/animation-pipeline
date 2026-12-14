// B3c · 时间轴坞：一段的刻度 + 选中实例的行为块（arch-4 G8：一实例一轨）
//
// 拖动的手感在 2026-12-15 定成这样：
//   - **拖的时候只预览**（`preview` 是坞里的临时覆盖值），松手才 `onEdit` 落一次盘；
//   - 拖右端改 `dur`，拖块身改 `at`，点一下选中（检查器据此展开参数）。
// 为什么预览放在坞而不是轨里：轨是复用件（摄像区也要用），它必须零状态；
// "正在拖的那一块长什么样"是**这一页的**会话，归坞管。
import { useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { Scale } from '../../components/widgets/Scale.tsx';
import { BehaviorTrack } from '../../components/widgets/BehaviorTrack.tsx';
import type { TrackBehavior } from '../../components/widgets/BehaviorTrack.tsx';
import type { DragCommand } from '../../commands.ts';
import type { BehaviorPatch } from '../patch.ts';

export interface TimelineDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly beats: readonly { at: Secs; intent?: string }[];
  readonly pxPerSec?: number;
  readonly selectedBid?: string | null;
  readonly onSelectBid?: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
}

interface Preview {
  readonly bid: string;
  readonly at?: number;
  readonly dur?: number;
}

const patchOf = (command: DragCommand): BehaviorPatch => (command.type === 'drag.edge' ? { dur: command.dur } : { at: command.at });

export function TimelineDock({ clip, instanceId, beats, pxPerSec = 120, selectedBid = null, onSelectBid, onEdit }: TimelineDockProps) {
  const [preview, setPreview] = useState<Preview | null>(null);
  if (clip === null) return <Empty>还没有读到段。</Empty>;
  if (instanceId === null) return <Empty>点画布上的实例，这里显示它的行为轨。</Empty>;

  const behaviors = clip.behaviors.filter((behavior) => behavior.id === instanceId);
  if (behaviors.length === 0) return <Empty>“{instanceId}” 在这一段里没有行为块。</Empty>;

  const shown: TrackBehavior[] = behaviors.map((behavior) =>
    preview !== null && preview.bid === behavior.bid
      ? { ...behavior, at: preview.at ?? behavior.at, dur: preview.dur ?? behavior.dur }
      : behavior,
  );

  return (
    <div data-testid="timeline-dock" data-instance={instanceId}>
      <Scale duration={clip.duration} step={0.5} pxPerSec={pxPerSec} beats={beats} />
      <div style={{ marginTop: 6 }}>
        <BehaviorTrack
          behaviors={shown}
          pxPerSec={pxPerSec}
          selectedBid={selectedBid}
          onSelect={(bid) => onSelectBid?.(bid)}
          onPreview={(command) =>
            setPreview(command.type === 'drag.edge' ? { bid: command.bid, dur: command.dur } : { bid: command.bid, at: command.at })
          }
          onCommand={(command) => {
            setPreview(null);
            onEdit(clip.id, command.bid, patchOf(command));
          }}
        />
      </div>
    </div>
  );
}
