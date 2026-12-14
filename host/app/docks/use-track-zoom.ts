// 时间轴的 Ctrl+滚轮缩放。
//
// 坞里的 px/s 平时由 `useTrackScale` 按坞宽自适应（60–240）。那是"整段铺满一屏"一个档位，
// 长段（夹到下限 60）里 0.2s 的块只有 12px，抓不住也看不清；短段里想对齐两个块又嫌不够细。
// 缩放就是在这一个档位之外再给一把手动旋钮：Ctrl+滚轮。纯滚轮不动（交给浏览器的横向滚动）。
import { useEffect } from 'react';
import type { RefObject } from 'react';

/** 缩放档位的上下限（px/s）：30 以下块抓不住，600 以上一个 3s 段要滚很久才看得完。 */
const MIN_PX = 30;
const MAX_PX = 600;
/** 一格 1.25 倍：按住 Ctrl 滚几格就能从"整段"到"逐块"，不至于一滚就飞。 */
const STEP = 1.25;

/** 缩放一档（`dir > 0` 放大）。取整是为了让 `data-px` 好看，也便于断言。 */
export function zoomed(current: number, dir: 1 | -1): number {
  const next = dir > 0 ? current * STEP : current / STEP;
  return Math.round(Math.min(MAX_PX, Math.max(MIN_PX, next)));
}

/**
 * 在 `ref` 上挂 Ctrl+滚轮。
 *
 * 必须用原生监听而不是 React 的 `onWheel`：React 把 wheel 挂成 passive，
 * `preventDefault()` 不生效，Ctrl+滚轮会变成浏览器整页缩放。
 */
export function useCtrlWheelZoom(
  ref: RefObject<HTMLElement | null>,
  onZoom: (dir: 1 | -1) => void,
  enabled: boolean,
): void {
  useEffect(() => {
    const el = ref.current;
    if (el === null || !enabled) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      // 往上滚（deltaY < 0）= 放大，跟浏览器 Ctrl+滚轮的方向一致；反过来的话手会一直拧错。
      onZoom(event.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ref, onZoom, enabled]);
}