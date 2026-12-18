// 时间轴坞（外面那层 DockFrame + 两次 seek 的换算）。
//
// 为什么单独一个文件：① `Docks` 会被尺寸门禁盯上；② 这里有一处**只有这个坞知道**的换算——
// 播放头拖出来的是"段内时刻"，而 `seek` 收的是"全片世界时刻"，加减 `clipStart` 得贴着坞做。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { dispatchSession } from '../commands.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { SubPatch } from '../patch-subs.ts';
import type { ClipSpan } from '../spans.ts';
import { TimelineDock } from './TimelineDock.tsx';

export interface TimelineFrameProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly beats: readonly { at: Secs; intent?: string }[];
  readonly bid: string | null;
  readonly onSelectBid: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  /** 播放头在本段内的时刻。 */
  readonly at: number;
  /** 这一段在全片里的起点。 */
  readonly clipStart: number;
  readonly spans: readonly ClipSpan[];
  /** 字幕：加一句（落下时给段内时刻）、改一句（拖块松手）。 */
  readonly onSubAdd?: (at: Secs) => void;
  readonly onSubPatch?: (bid: string, patch: SubPatch) => void;
}

export function TimelineFrame({ clip, instanceId, beats, bid, onSelectBid, onEdit, at, clipStart, spans, onSubAdd, onSubPatch }: TimelineFrameProps) {
  return (
    <DockFrame id="timeline" title="时间轴" page="clip">
      {/* 一行操作提示：手测第一次进来时，没人知道块能拖、空白能点、空格能播。
          2026-12-16：整句 68 字在 1064 宽里换行挤爆时间轴，只留最常用四条，其余进 title。 */}
      <p
        data-testid="timeline-hint"
        className="note"
        title="拖块改起点 · 拖右端改时长 · 点空白跳播放头 · 空格播放/停 · Delete 删选中的块 · 方向键微移实例（Shift ×10）· Ctrl+滚轮缩放"
      >
        拖块改起点 · 拖右端改时长 · 点空白跳播放头 · 空格播放 · Ctrl+滚轮缩放
      </p>
      <TimelineDock
        clip={clip}
        instanceId={instanceId}
        beats={beats}
        selectedBid={bid}
        onSelectBid={onSelectBid}
        onEdit={onEdit}
        local={at}
        // 坞里拖出来的是段内时刻，`seek` 要的是全片时刻：在这里加回段起点。
        onSeek={(local) => dispatchSession({ k: 'seek', t: clipStart + local })}
        spans={spans}
        onSeekGlobal={(global) => dispatchSession({ k: 'seek', t: global })}
        clipStart={clipStart}
        onSubAdd={onSubAdd}
        onSubPatch={onSubPatch}
      />
    </DockFrame>
  );
}
