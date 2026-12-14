// B3c · 行为轨：零状态、只发命令
//
// **零状态是硬要求**（todo-3 已知坑 3）：组件里不许有 `useState` / `useRef` 存"正在拖的哪一块"。
// 一旦存了，摄像区复用它的那天就要把拖拽会话拆出去。会话本身在 `track-drag.ts` 里（存在 DOM 的
// `dataset` 上），这里只负责把指针事件接上去。
//
// 2026-12-15 的两处手感（都是为了剪辑页手测）：
//   1. **拖动期间只预览、不落盘**：原先每个 `pointermove` 都发一条命令 → 每次都写一遍盘，
//      拖三秒就是几十次 `/op`，撤销栈被微步塞满。现在 move 只发 `onPreview`，松手才发 `onCommand`
//      —— 一次拖拽 = 一条命令 = 一层撤销。
//   2. **整块可拖**（改 `at`）、**点一下选中**：原先只有右端 6px 能拖，块的起点只能去检查器里敲数。
//   3. **右端手柄整块落在块内**（2026-12-16）：原先 `right:-3 / width:6`，一半溢出块外，而溢出的
//      那 3px 在 `elementFromPoint` 眼里是轨道本身——手测手感是"右边缘只有一半能抓住"。
import type { PointerEvent } from 'react';
import type { DragCommand } from '../../commands';
import { applyPreview, beginDrag, clearDrag, commandOf, readDrag } from './track-drag.ts';
import type { DragMode, TrackBehavior } from './track-drag.ts';
import { BLOCK_H, blockStyle } from './block-look.ts';

export type { TrackBehavior } from './track-drag.ts';

export interface BehaviorTrackProps {
  readonly behaviors: readonly TrackBehavior[];
  /** 与 `Scale` 共用同一个数：两处各算一次，块与刻度就会错位。 */
  readonly pxPerSec: number;
  /** 松手时发（一次拖拽一条）。 */
  readonly onCommand?: (command: DragCommand) => void;
  /** 拖动中途发（只用来预览，调用方不该落盘）。 */
  readonly onPreview?: (command: DragCommand) => void;
  /** 点一下块：选中它（检查器据此展开参数）。 */
  readonly onSelect?: (bid: string) => void;
  /** 当前选中的块：给它加个描边，人知道拖的是哪一块。 */
  readonly selectedBid?: string | null;
  /** 时长下限：拖到 0 或负数没有意义（schema 也要求 > 0）。 */
  readonly minDur?: number;
  /**
   * 块上写什么。缺省写 `action`；字幕轨传文本内容（写 "text" 的话每条都一样，看不出是哪句）。
   */
  readonly labelOf?: (behavior: TrackBehavior) => string;
  /** 只给测试认：字幕块要能与行为块分开找（`sub-block`）。 */
  readonly kind?: string;
  /**
   * 块排在第几行（0 起）。缺省全在第 0 行。
   * 字幕轨用它把**时间上重叠**的两句错开——否则后写的那块盖住前一块，轨上看着像少了一句。
   */
  readonly laneOf?: (behavior: TrackBehavior) => number;
  /** 一共几行：容器高度按它算，不然第二行会压到下面的坞上。 */
  readonly lanes?: number;
}

export function BehaviorTrack({
  behaviors,
  pxPerSec,
  onCommand,
  onPreview,
  onSelect,
  selectedBid = null,
  minDur,
  labelOf,
  kind,
  laneOf,
  lanes = 1,
}: BehaviorTrackProps) {
  const start = (event: PointerEvent<HTMLElement>, behavior: TrackBehavior, mode: DragMode): void => {
    beginDrag(event.currentTarget, behavior, mode, event.clientX);
    // happy-dom 里可能没有指针捕获；有就捕获（拖出边界也收得到 move），没有就照常冒泡。
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const move = (event: PointerEvent<HTMLElement>): void => {
    const handle = event.currentTarget;
    const session = readDrag(handle);
    if (session === null) return;
    const command = commandOf(session, event.clientX, pxPerSec, minDur);
    if (command === null) return;
    applyPreview(handle, command, pxPerSec);
    onPreview?.(command);
  };

  const end = (event: PointerEvent<HTMLElement>): void => {
    const handle = event.currentTarget;
    const session = readDrag(handle);
    handle.releasePointerCapture?.(event.pointerId);
    clearDrag(handle);
    if (session === null) return;
    const command = commandOf(session, event.clientX, pxPerSec, minDur);
    if (command !== null) onCommand?.(command);
  };

  return (
    // 块是绝对定位的，容器自己得有高度——否则块压到下面那个坞上去（截图里"属性"标题被块盖住）。
    <div className="behavior-track" data-testid="behavior-track" style={{ position: 'relative', height: behaviors.length === 0 ? 0 : BLOCK_H * lanes }}>
      {behaviors.map((behavior) => (
        <div
          key={behavior.bid}
          className="behavior-block"
          data-bid={behavior.bid}
          data-action={behavior.action}
          data-kind={kind}
          data-selected={selectedBid === behavior.bid ? '1' : '0'}
          style={blockStyle(behavior.at, behavior.dur, pxPerSec, behavior.action, selectedBid === behavior.bid, laneOf?.(behavior) ?? 0)}
          onPointerDown={(event) => {
            onSelect?.(behavior.bid);
            start(event, behavior, 'body');
          }}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <span className="behavior-label">{labelOf?.(behavior) ?? behavior.action}</span>
          <span
            className="behavior-edge"
            data-testid={`edge-${behavior.bid}`}
            style={{ position: 'absolute', right: 0, top: 0, width: 8, height: BLOCK_H, cursor: 'ew-resize' }}
            onPointerDown={(event) => {
              event.stopPropagation();
              onSelect?.(behavior.bid);
              start(event, behavior, 'edge');
            }}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          />
        </div>
      ))}
    </div>
  );
}

