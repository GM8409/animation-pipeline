// B3c · 行为轨：零状态、只发命令
//
// **零状态是硬要求**（todo-3 已知坑 3）：组件里不许有 `useState` / `useRef` 存"正在拖的哪一块"。
// 一旦存了，摄像区复用它的那天就要把拖拽会话拆出去。会话本身在 `track-drag.ts` 里（存在 DOM 的
// `dataset` 上），这里只负责把指针事件接上去。
//
// 2026-12-15 的两处手感（都是为了剪辑页手测）：
//   1. **拖动期间只预览、不落盘**：move 只发 `onPreview`，松手才发 `onCommand` —— 一次拖拽 = 一条命令。
//   2. **整块可拖**（改 `at`）、**点一下选中**；右端 6px 手柄整块落在块内，不会一半溢出抓不住。
//   3. **拖出轨道脱轨**（2026-12-17）：鼠标在原轨道行的 26px 带内只发横向命令；一离开所在行
//      就通过 `onVisual` 报 dy 把块挂到鼠标上，松手由 `onCommand` 带 clientY 吸回最近轨。
import type { PointerEvent } from 'react';
import type { DragCommand } from '../../commands';
import { applyPreview, beginDrag, clearDrag, commandOf, readDrag, visualOfDrag } from './track-drag.ts';
import type { DragMode, DragVisual, TrackBehavior } from './track-drag.ts';
import { BLOCK_H, blockStyle } from './block-look.ts';

export type { TrackBehavior } from './track-drag.ts';

export interface DragVisualView extends DragVisual {
  /** 松手回吸中：允许 CSS transition 把块从鼠标处滑回轨道。 */
  readonly dropping?: boolean;
}

export interface DropMeta extends DragVisual {
  readonly clientY: number;
}

export interface BehaviorTrackProps {
  readonly behaviors: readonly TrackBehavior[];
  /** 与 `Scale` 共用同一个数：两处各算一次，块与刻度就会错位。 */
  readonly pxPerSec: number;
  /** 松手时发（一次拖拽一条）；meta 带松手位置给剪辑时间轴找最近轨。 */
  readonly onCommand?: (command: DragCommand, meta: DropMeta) => void;
  /** 拖动中途发（只用来预览，调用方不该落盘）。 */
  readonly onPreview?: (command: DragCommand) => void;
  /** 纵向脱轨预览：`detached` 为真时块应跟手垂直偏移 `dy`；回轨 / 取消时发 null。 */
  readonly onVisual?: (bid: string, visual: DragVisual | null) => void;
  /** 调用方按 bid 交给块渲染的纵向预览（脱轨跟手 / 松手回吸）。 */
  readonly visualOf?: (bid: string) => DragVisualView | null;
  /** 只纵向拖出轨道、横向没过 3px 阈值就松手：不写盘，但可以把块落进最近的轨。 */
  readonly onDropLane?: (bid: string, clientY: number) => void;
  /** 点一下块：选中它（检查器据此展开参数）。 */
  readonly onSelect?: (bid: string) => void;
  /** 当前选中的块：给它加个描边，人知道拖的是哪一块。 */
  readonly selectedBid?: string | null;
  /** 时长下限：拖到 0 或负数没有意义（schema 也要求 > 0）。 */
  readonly minDur?: number;
  /** 块上写什么。缺省写 `action`；字幕轨传文本内容。 */
  readonly labelOf?: (behavior: TrackBehavior) => string;
  /** 只给测试认：字幕块要能与行为块分开找（`sub-block`）。 */
  readonly kind?: string;
  /** 块排在第几行（0 起）；字幕轨用它把时间上重叠的两句错开。 */
  readonly laneOf?: (behavior: TrackBehavior) => number;
  /** 一共几行：容器高度按它算，不然第二行会压到下面的坞上。 */
  readonly lanes?: number;
}

interface TrackBlockProps {
  readonly behavior: TrackBehavior;
  readonly pxPerSec: number;
  readonly minDur?: number;
  readonly label: string;
  readonly kind?: string;
  readonly lane: number;
  readonly selected: boolean;
  readonly visual: DragVisualView | null;
  readonly onSelect?: (bid: string) => void;
  readonly start: (event: PointerEvent<HTMLElement>, behavior: TrackBehavior, mode: DragMode) => void;
  readonly move: (event: PointerEvent<HTMLElement>) => void;
  readonly end: (event: PointerEvent<HTMLElement>) => void;
}

function TrackBlock({ behavior, pxPerSec, minDur, label, kind, lane, selected, visual, onSelect, start, move, end }: TrackBlockProps) {
  return (
    <div
      className="behavior-block"
      data-bid={behavior.bid}
      data-action={behavior.action}
      data-kind={kind}
      data-selected={selected ? '1' : '0'}
      data-dragging={visual !== null && visual.dropping !== true ? '1' : undefined}
      data-detached={visual?.detached === true ? '1' : undefined}
      data-dropping={visual?.dropping === true ? '1' : undefined}
      style={{
        ...blockStyle(behavior.at, behavior.dur, pxPerSec, behavior.action, selected, lane),
        ...(visual === null ? {} : { transform: `translateY(${visual.dy}px)`, zIndex: 30 }),
      }}
      onPointerDown={(event) => {
        onSelect?.(behavior.bid);
        start(event, behavior, 'body');
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="behavior-label">{label}</span>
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
  );
}

export function BehaviorTrack({
  behaviors,
  pxPerSec,
  onCommand,
  onPreview,
  onVisual,
  visualOf,
  onDropLane,
  onSelect,
  selectedBid = null,
  minDur,
  labelOf,
  kind,
  laneOf,
  lanes = 1,
}: BehaviorTrackProps) {
  const start = (event: PointerEvent<HTMLElement>, behavior: TrackBehavior, mode: DragMode): void => {
    beginDrag(event.currentTarget, behavior, mode, event.clientX, event.clientY);
    // happy-dom 里可能没有指针捕获；有就捕获（拖出边界也收得到 move），没有就照常冒泡。
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const move = (event: PointerEvent<HTMLElement>): void => {
    const handle = event.currentTarget;
    const session = readDrag(handle);
    if (session === null) return;
    const visual = visualOfDrag(session, handle, event.clientY);
    if (visual !== null) onVisual?.(session.bid, visual);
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
    const visual = visualOfDrag(session, handle, event.clientY) ?? { detached: false, dy: 0 };
    const command = commandOf(session, event.clientX, pxPerSec, minDur);
    if (command === null) {
      onVisual?.(session.bid, null);
      if (visual.detached) onDropLane?.(session.bid, event.clientY);
      return;
    }
    onCommand?.(command, { ...visual, clientY: event.clientY });
  };

  return (
    // 块是绝对定位的，容器自己得有高度——否则块压到下面那个坞上去（截图里"属性"标题被块盖住）。
    <div className="behavior-track" data-testid="behavior-track" style={{ position: 'relative', height: behaviors.length === 0 ? 0 : BLOCK_H * lanes }}>
      {behaviors.map((behavior) => (
        <TrackBlock
          key={behavior.bid}
          behavior={behavior}
          pxPerSec={pxPerSec}
          minDur={minDur}
          label={labelOf?.(behavior) ?? behavior.action}
          kind={kind}
          lane={laneOf?.(behavior) ?? 0}
          selected={selectedBid === behavior.bid}
          visual={visualOf?.(behavior.bid) ?? null}
          onSelect={onSelect}
          start={start}
          move={move}
          end={end}
        />
      ))}
    </div>
  );
}