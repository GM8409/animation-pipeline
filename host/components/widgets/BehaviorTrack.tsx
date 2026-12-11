// B2c · 行为轨：零状态、只发命令
//
// **零状态是硬要求**（todo-3 已知坑 3）：组件里不许有 `useState` / `useRef` 存"正在拖的哪一块"。
// 一旦存了，摄像区复用它的那天就要把拖拽会话拆出去。这里把会话放在 DOM 上：
// `pointerdown` 时把起点写进 `dataset`，`pointermove` 现读现算，`pointerup` 清掉。
// React 不参与中间帧——谁要看得见，谁去接 `onCommand` 改数据（B3 的 op）。
import type { PointerEvent } from 'react';
import type { DragEdgeCommand } from '../../commands';
import round4 from '../../../runtime/round';
import type { Secs } from '../../../contract/types';

export interface TrackBehavior {
  readonly bid: string;
  readonly action: string;
  readonly at: Secs;
  readonly dur: Secs;
}

export interface BehaviorTrackProps {
  readonly behaviors: readonly TrackBehavior[];
  /** 与 `Scale` 共用同一个数：两处各算一次，块与刻度就会错位。 */
  readonly pxPerSec: number;
  /** 拖右端之外的动作（点击选中、双击改文案）在 B3，这里只发 `drag.edge`。 */
  readonly onCommand?: (command: DragEdgeCommand) => void;
  /** 时长下限：拖到 0 或负数没有意义（schema 也要求 > 0）。 */
  readonly minDur?: Secs;
}

export function BehaviorTrack({ behaviors, pxPerSec, onCommand, minDur = 0.05 }: BehaviorTrackProps) {
  const startEdgeDrag = (event: PointerEvent<HTMLSpanElement>, behavior: TrackBehavior) => {
    const handle = event.currentTarget;
    const parent = handle.parentElement;
    if (parent === null) return;
    // 会话写在 DOM 上，不写进组件状态：组件不重渲染也能连续算出 dur。
    handle.dataset.startX = String(event.clientX);
    handle.dataset.baseDur = String(behavior.dur);
    handle.dataset.bid = behavior.bid;
    // happy-dom 里可能没有指针捕获；有就捕获（拖出边界也收得到 move），没有就照常冒泡。
    handle.setPointerCapture?.(event.pointerId);
  };

  const moveEdge = (event: PointerEvent<HTMLSpanElement>) => {
    const handle = event.currentTarget;
    const startX = handle.dataset.startX;
    const baseDur = handle.dataset.baseDur;
    const bid = handle.dataset.bid;
    if (startX === undefined || baseDur === undefined || bid === undefined) return;

    const dx = event.clientX - Number(startX);
    const dur = Math.max(minDur, Number(baseDur) + dx / pxPerSec);
    onCommand?.({ type: 'drag.edge', bid, dur: round4(dur) });
  };

  const endEdgeDrag = (event: PointerEvent<HTMLSpanElement>) => {
    const handle = event.currentTarget;
    handle.releasePointerCapture?.(event.pointerId);
    delete handle.dataset.startX;
    delete handle.dataset.baseDur;
    delete handle.dataset.bid;
  };

  return (
    <div className="behavior-track" data-testid="behavior-track" style={{ position: 'relative' }}>
      {behaviors.map((behavior) => (
        <div
          key={behavior.bid}
          className="behavior-block"
          data-bid={behavior.bid}
          data-action={behavior.action}
          style={{
            position: 'absolute',
            left: behavior.at * pxPerSec,
            width: behavior.dur * pxPerSec,
            height: 18,
          }}
        >
          <span className="behavior-label">{behavior.action}</span>
          <span
            className="behavior-edge"
            data-testid={`edge-${behavior.bid}`}
            style={{ position: 'absolute', right: -3, top: 0, width: 6, height: 18, cursor: 'ew-resize' }}
            onPointerDown={(event) => startEdgeDrag(event, behavior)}
            onPointerMove={moveEdge}
            onPointerUp={endEdgeDrag}
            onPointerCancel={endEdgeDrag}
          />
        </div>
      ))}
    </div>
  );
}
