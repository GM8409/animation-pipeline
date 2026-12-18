// 时间轴行：底部第三行，只放时间轴；高度可拖（row 滑条）。
//
// 从 `Editor` 搬出来是为了不撞 80 行门禁：壳只把当前段 / 刻度 / 回调递进来，
// 滑条的状态（高度）由壳持有，这里只负责摆。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { SubPatch } from '../patch-subs.ts';
import type { EditHandle } from '../hooks/useEditClip.ts';
import type { ClipSpan } from '../spans.ts';
import { TimelineFrame } from '../docks/TimelineFrame.tsx';
import { SizeGrip } from './SizeGrip.tsx';

export interface TimelineRowProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly at: number;
  readonly clipStart: number;
  readonly beats: readonly { readonly at: Secs; readonly intent?: string }[];
  readonly spans: readonly ClipSpan[];
  readonly bid: string | null;
  readonly onSelectBid: (bid: string | null) => void;
  readonly onEdit: EditHandle['edit'];
  readonly onSubAdd?: (at: Secs) => void;
  readonly onSubPatch?: (bid: string, patch: SubPatch) => void;
  readonly timelineH: number;
  readonly onTimelineResize: (next: number) => void;
}

export function TimelineRow(props: TimelineRowProps) {
  const { clip, instanceId, at, clipStart, beats, spans, bid, onSelectBid, onEdit, onSubAdd, onSubPatch, timelineH, onTimelineResize } = props;
  return (
    <div className="timeline-row" style={{ height: timelineH }}>
      <SizeGrip orientation="row" size={timelineH} min={120} max={520} onResize={onTimelineResize} testId="timeline-grip" />
      <TimelineFrame
        clip={clip}
        instanceId={instanceId}
        beats={beats}
        bid={bid}
        onSelectBid={onSelectBid}
        onEdit={onEdit}
        at={at}
        clipStart={clipStart}
        spans={spans}
        onSubAdd={onSubAdd}
        onSubPatch={onSubPatch}
      />
    </div>
  );
}
