// 字幕轨（坞里的一行）：标题 + 「＋字幕」 + 这一段的字幕块。
//
// 为什么单独一个文件而不是塞进 `TimelineDock`：坞那个函数已经贴着 80 行的门禁，
// 而字幕这一行有三件自己的事（加按钮落在播放头、拖动只预览、块上写文本而不是 action）。
//
// 复用 `BehaviorTrack` 而不是另写一份：拖块、拖右端、点选中、只预览不落盘这一整套手感
// 在那边已经调好了（`track-drag.ts` 的会话 + `block-look.ts` 的样式）。这里只做两个映射：
//   · 文本块 → `TrackBehavior`（`action` 固定 `'text'`，`label` 换成文本）；
//   · 拖出来的 `DragCommand` → `SubPatch`（`drag.move` 改 at，`drag.edge` 改 dur）。
import { useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { TextBlock } from '../../../contract/schema/channel.ts';
import type { Secs } from '../../../contract/types.ts';
import { textBlocksOf } from '../../../runtime/channels.ts';
import type { DragCommand } from '../../commands.ts';
import { BehaviorTrack } from '../../components/widgets/BehaviorTrack.tsx';
import type { SubPatch } from '../patch-subs.ts';

export interface SubLaneProps {
  readonly clip: Clip;
  readonly pxPerSec: number;
  /** 段内时刻：新块落在这儿。 */
  readonly local: number;
  readonly selectedBid?: string | null;
  readonly onSelect?: (bid: string | null) => void;
  readonly onAdd?: (at: Secs) => void;
  readonly onPatch?: (bid: string, patch: SubPatch) => void;
}

const LABEL_MAX = 14;

/**
 * 把块分到若干行：贪心区间着色。时间上不重叠的块留在同一行，重叠的往下挪一行。
 *
 * 为什么需要：两句重叠（对白压旁白）时，后写的那块会盖住前一块，轨上看着像丢了一句。
 * 返回 `[bid → 行号, 行数]`。
 */
function place(blocks: readonly TextBlock[]): { readonly laneOf: Map<string, number>; readonly lanes: number } {
  const ends: number[] = [];
  const laneOf = new Map<string, number>();
  for (const block of [...blocks].sort((a, b) => a.at - b.at)) {
    let lane = ends.findIndex((end) => end <= block.at + 1e-9);
    if (lane === -1) {
      lane = ends.length;
      ends.push(0);
    }
    ends[lane] = block.at + block.dur;
    laneOf.set(block.bid, lane);
  }
  return { laneOf, lanes: Math.max(1, ends.length) };
}

export function SubLane({ clip, pxPerSec, local, selectedBid = null, onSelect, onAdd, onPatch }: SubLaneProps) {
  // 预览在这里自己管：`BehaviorTrack` 必须零状态（摄像区要复用它），而坞可以有。
  const [preview, setPreview] = useState<{ bid: string; at?: number; dur?: number } | null>(null);
  const blocks = textBlocksOf(clip);
  const shown = preview === null
    ? blocks
    : blocks.map((block) => (block.bid === preview.bid ? { ...block, at: preview.at ?? block.at, dur: preview.dur ?? block.dur } : block));
  // 行号按**预览后**的区间算：拖到别人头上时它会自己往下让一行，松手又可能回上去。
  const { laneOf, lanes } = place(shown);

  return (
    <div data-testid="sub-lane" data-count={blocks.length} style={{ marginTop: 6 }}>
      {/* 这一行是坞里的控件，不是轨道：pointerdown 必须挡住。
          轨道的 `trackHandlers` 在 pointerdown 上 `setPointerCapture`，捕获之后按钮收不到
          pointerup、click 根本不会派发——2026-12-15 手测里"点＋字幕没反应"就是这个。 */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 6, paddingBottom: 3 }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span style={{ color: '#6f6f7a', fontSize: 11 }}>字幕</span>
        {onAdd === undefined ? null : (
          <button
            type="button"
            data-testid="add-sub"
            className="control"
            style={{ fontSize: 11, padding: '0 6px' }}
            onClick={() => onAdd(local)}
          >
            ＋ 字幕
          </button>
        )}
        {blocks.length === 0 ? <span style={{ color: '#4f4f58', fontSize: 11 }}>这一段还没有字幕</span> : null}
      </div>
      <BehaviorTrack
        kind="sub"
        behaviors={shown.map(toRow)}
        pxPerSec={pxPerSec}
        selectedBid={selectedBid}
        onSelect={(bid) => onSelect?.(bid)}
        onPreview={(command) => setPreview(previewOfSub(command))}
        onCommand={(command) => {
          setPreview(null);
          onPatch?.(command.bid, patchOfSub(command));
        }}
        labelOf={(row) => {
          const text = blocks.find((block) => block.bid === row.bid)?.text ?? '';
          if (text.trim() === '') return '（空）';
          return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX)}…` : text;
        }}
        laneOf={(row) => laneOf.get(row.bid) ?? 0}
        lanes={lanes}
      />
    </div>
  );
}

/** 字幕块 → 轨上的行。`action` 只是给 `block-look` 配色用的键（`text` 有单独一色）。 */
function toRow(block: TextBlock) {
  return { bid: block.bid, action: 'text', at: block.at, dur: block.dur };
}

const previewOfSub = (command: DragCommand): { bid: string; at?: number; dur?: number } =>
  command.type === 'drag.edge' ? { bid: command.bid, dur: command.dur } : { bid: command.bid, at: command.at };

const patchOfSub = (command: DragCommand): SubPatch =>
  command.type === 'drag.edge' ? { dur: command.dur } : { at: command.at };