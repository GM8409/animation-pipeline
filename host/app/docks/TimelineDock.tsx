// B3c · 时间轴坞：段条 + 一段的刻度与播放头 + 选中实例的行为块（arch-4 G8：一实例一轨）
//
// 拖动的手感在 2026-12-15 定成这样：
//   - **拖的时候只预览**（`preview` 是坞里的临时覆盖值），松手才 `onEdit` 落一次盘；
//   - 拖右端改 `dur`，拖块身改 `at`，点一下选中（检查器据此展开参数）。
// 2026-12-15 夜加了两件"手测必需"：
//   - **播放头**：刻度上一条竖线，点空白处直接跳过去（`seek` 不写盘，所以拖起来没有副作用）；
//   - **段条**：intro/body/outro 点哪段跳哪段。没有它，想去 outro 只能按空格等它流过去。
// 会话（预览值、按住不放的标记）在 `track-session.ts` 里，轨仍是零状态；这一层只管画。
// 2026-12-15 深夜：**刻度自适应坞宽**。原先钉死 120px/s，3 秒的段只占 360px，坞里三分之二空着，
// 拖半秒要跟 60px 的格子较劲。现在按坞实测宽度算，夹在 60–240px/s；显式传 pxPerSec 的调用方
// （单测、截图脚本要稳定像素）仍然用传进来的值。
import { useCallback, useRef, useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { Scale } from '../../components/widgets/Scale.tsx';
import { BehaviorTrack } from '../../components/widgets/BehaviorTrack.tsx';
import type { BehaviorPatch } from '../patch.ts';
import type { ClipSpan } from '../spans.ts';
import { globalOf } from '../spans.ts';
import { ClipBar } from './ClipBar.tsx';
import { PlayHead } from './PlayHead.tsx';
import { SubLane } from './SubLane.tsx';
import type { SubPatch } from '../patch-subs.ts';
import { patchOf, previewOf, trackHandlers, withPreview } from './track-session.ts';
import { useTrackScale } from './use-track-scale.ts';
import { stepFor, trackWidth } from './timeline-geometry.ts';
import { useTrackFollow } from './use-track-follow.ts';
import { useCtrlWheelZoom, zoomed } from './use-track-zoom.ts';
import type { TrackPreview } from './track-session.ts';

export interface TimelineDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly beats: readonly { at: Secs; intent?: string }[];
  readonly pxPerSec?: number;
  readonly selectedBid?: string | null;
  readonly onSelectBid?: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  /** 播放头在**本段内**的时刻（`clipAt` 给的 local）。 */
  readonly local?: number;
  /** 拖播放头 / 点空白处：把段内时刻交出去（壳换成一次 `seek`）。 */
  readonly onSeek?: (local: number) => void;
  /** 全片的段位置（给段条用）。少于两段不显示。 */
  readonly spans?: readonly ClipSpan[];
  /** 点段条：跳到该段头（全局时刻）。 */
  readonly onSeekGlobal?: (t: number) => void;
  /** 这一段在全片里的起点（世界时刻）：播放中把"活的 t"换算成段内位置用。 */
  readonly clipStart?: number;
  /** 加一句字幕：落在播头（段内时刻）。不给就不显示入口。 */
  readonly onSubAdd?: (at: Secs) => void;
  /** 改一句字幕的时间（拖块松手时发）。 */
  readonly onSubPatch?: (bid: string, patch: SubPatch) => void;
}

export function TimelineDock({
  clip,
  instanceId,
  beats,
  pxPerSec,
  selectedBid = null,
  onSelectBid,
  onEdit,
  local = 0,
  onSeek,
  spans = [],
  onSeekGlobal,
  clipStart = 0,
  onSubAdd,
  onSubPatch,
}: TimelineDockProps) {
  const [preview, setPreview] = useState<TrackPreview | null>(null);
  const scrubbing = useRef(false);
  // 手动缩放（Ctrl+滚轮）：null = 跟着坞宽自适应走。显式传 pxPerSec 的调用方（单测、截图）不受影响。
  const [zoom, setZoom] = useState<number | null>(null);
  const duration = clip?.duration ?? 0;
  const { boxRef, fitPx } = useTrackScale<HTMLDivElement>(duration);
  const px = pxPerSec ?? zoom ?? fitPx ?? 120;
  const onZoom = useCallback((dir: 1 | -1) => setZoom((prev) => zoomed(prev ?? fitPx ?? 120, dir)), [fitPx]);
  useCtrlWheelZoom(boxRef, onZoom, pxPerSec === undefined);
  // seek 之后把播放头拉回视野、播放中沿 t 跟随（细节见 `use-track-follow.ts`）。
  useTrackFollow({ boxRef, local, px, clipStart, duration });
  if (clip === null) return <Empty>还没有读到段。</Empty>;

  const behaviors = instanceId === null ? [] : clip.behaviors.filter((behavior) => behavior.id === instanceId);
  const emptyHint = instanceId === null ? '点画布上的实例，这里显示它的行为轨。' : `“${instanceId}” 在这一段里没有行为块。`;

  return (
    <div data-testid="timeline-dock" data-instance={instanceId ?? ''}>
      {spans.length > 1 ? <ClipBar spans={spans} currentId={clip.id} onPick={(span) => onSeekGlobal?.(globalOf(span, 0))} /> : null}
      <div
        ref={boxRef}
        data-testid="timeline-scroll"
        style={{ overflowX: 'auto', overflowY: 'hidden' }}
      >
        <div
          data-testid="timeline-track"
          data-px={px}
          style={{ position: 'relative', touchAction: 'none', cursor: 'crosshair', width: trackWidth(clip.duration, px) }}
          {...trackHandlers({ clip, pxPerSec: px, scrubbing, onSeek })}
        >
          <Scale duration={clip.duration} step={stepFor(px)} pxPerSec={px} beats={beats} />
          <div className="mt-6">
            {behaviors.length === 0 ? null : (
              <BehaviorTrack
                behaviors={withPreview(behaviors, preview)}
                pxPerSec={px}
                selectedBid={selectedBid}
                onSelect={(bid) => onSelectBid?.(bid)}
                onPreview={(command) => setPreview(previewOf(command))}
                onCommand={(command) => {
                  setPreview(null);
                  onEdit(clip.id, command.bid, patchOf(command));
                }}
              />
            )}
          </div>
          <SubLane
            clip={clip}
            pxPerSec={px}
            local={local}
            selectedBid={selectedBid}
            onSelect={onSelectBid}
            onAdd={onSubAdd}
            onPatch={onSubPatch}
          />
          <PlayHead local={local} pxPerSec={px} clipStart={clipStart} duration={duration} />
        </div>
      </div>
      {/* 空态挪到轨区外面：以前塞在 track 里，播放头那条红线会直接穿过这句字（2026-12-16 手操看到） */}
      {behaviors.length === 0 ? <Empty>{emptyHint}</Empty> : null}
    </div>
  );
}



