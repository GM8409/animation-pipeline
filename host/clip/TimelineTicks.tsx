import { useLayoutEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import { tickStepFor } from './clip-scale.ts';

// 按半屏左右分块。前后留缓冲，播放头移动时复用整组节点。
const STRIDE = 512;

export function visibleTicks(duration: number, pps: number, step: number, left: number, width: number) {
  const ticks: number[] = [];
  if (!(duration > 0 && pps > 0 && step > 0)) return ticks;
  const start = Math.max(0, Math.floor((left - STRIDE) / (step * pps)));
  const end = Math.min(duration, (left + width + 2 * STRIDE) / pps);
  for (let i = start; i * step < end - 1e-6; i++) ticks.push(i * step);
  if (end === duration) ticks.push(duration);
  return ticks;
}

export function useTimelineTicks(scroll: RefObject<HTMLDivElement | null>, duration: number,
  pps: number, global: boolean) {
  const active = duration > 0;
  const [range, setRange] = useState({ left: 0, width: 0 });
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !active) return;
    let previousLeft = -1;
    let previousWidth = -1;
    const measure = (): void => {
      const left = Math.floor(el.scrollLeft / STRIDE) * STRIDE;
      const width = el.clientWidth;
      if (left === previousLeft && width === previousWidth) return;
      previousLeft = left;
      previousWidth = width;
      setRange(prev => prev.left === left && prev.width === width ? prev : { left, width });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure);
    return () => {
      el.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [scroll, active, pps]);

  return useMemo(() => {
    const step = tickStepFor(pps, global ? 64 : 56);
    const times = visibleTicks(duration, pps, step, range.left, range.width);
    const className = global ? 'clip-gtl-tick' : 'clip-tl-tick';
    return times.map(time => {
      const last = time === duration;
      const x = time * pps;
      // 末端标签向左排，避免撑出横向滚动条。挨得太近时只保留刻线。
      const label = last ? x >= 60 : (duration - time) * pps >= 100 || time === 0;
      const style = last
        ? { right: `calc(100% - ${x}px)`, borderLeft: 0, borderRight: '1px solid #333c48', paddingRight: 4 }
        : { left: x };
      return (
        <span className={className} key={time} style={style}>
          {label ? `${Number(time.toFixed(4))}s` : null}
        </span>
      );
    });
  }, [duration, pps, range, global]);
}
