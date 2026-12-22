import { useLayoutEffect, useRef, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { clamp } from './clip-scale.ts';

export interface TimelineView {
  pps: number | null;
  autoFit: boolean;
  scrollLeft: number;
}

interface Options {
  scroll: RefObject<HTMLDivElement | null>;
  duration: number;
  playhead: number;
  min: number;
  max: number;
  clipId?: string;
  saved?: MutableRefObject<TimelineView>;
}

export const PAD_X = 10;

// 按钮优先保持播放头的位置。它不在视口时，按视口中心缩放。
export function zoomLeft(left: number, width: number, pps: number, next: number,
  duration: number, playhead: number, pointer?: number): number {
  const head = PAD_X + playhead * pps - left;
  const x = pointer ?? (head >= 0 && head <= width ? head : width / 2);
  const time = clamp((left + x - PAD_X) / pps, 0, duration);
  return Math.max(0, PAD_X + time * next - x);
}

function fitScale(el: HTMLElement, opt: Options): number {
  const usable = Math.max(1, el.clientWidth - 2 * PAD_X - (opt.saved ? 0 : 16));
  return Math.min(opt.max, usable / Math.max(0.1, opt.duration));
}

export function useTimelineZoom(opt: Options) {
  const { scroll, saved, clipId } = opt;
  const active = opt.duration > 0;
  const [floor, setFloor] = useState(opt.min);
  const [view, setView] = useState(() => ({
    pps: saved?.current.pps ?? 90, scrollLeft: saved?.current.scrollLeft ?? 0,
    autoFit: saved?.current.pps == null || saved.current.autoFit,
  }));
  // 连续触控板事件可能由 React 合并，一直按待提交的视图累积。
  const pending = useRef<typeof view | null>(null);
  const update = (next: typeof view): void => {
    pending.current = next;
    setView(next);
  };
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !active) return;
    // 在新宽度生效之后再滚动，避免被旧 scrollWidth 截断。
    el.scrollLeft = view.scrollLeft;
    if (saved) Object.assign(saved.current, view, { scrollLeft: el.scrollLeft });
    if (pending.current === view) pending.current = null;
  }, [view, scroll, saved, active]);

  const measureFloor = (): void => {
    const el = scroll.current;
    if (el && active) setFloor(Math.min(opt.min, fitScale(el, opt)));
  };
  const fit = (): void => {
    const el = scroll.current;
    if (el && active) update({ pps: fitScale(el, opt), scrollLeft: 0, autoFit: true });
  };
  const zoom = (factor: number, clientX?: number): void => {
    const el = scroll.current;
    if (!el || !active) return;
    const old = pending.current ?? view;
    const pps = clamp(old.pps * factor, Math.min(opt.min, fitScale(el, opt)), opt.max);
    if (Math.abs(pps - old.pps) < 1e-9) return;
    const x = clientX === undefined ? undefined : clientX - el.getBoundingClientRect().left - el.clientLeft;
    const left = pending.current?.scrollLeft ?? el.scrollLeft;
    const target = zoomLeft(left, el.clientWidth, old.pps, pps, opt.duration, opt.playhead, x);
    const limit = opt.duration * pps + 2 * PAD_X + (saved ? 0 : 16) - el.clientWidth;
    update({ pps, autoFit: false, scrollLeft: clamp(target, 0, Math.max(0, limit)) });
  };
  const actions = useRef({ zoom, fit, measureFloor, autoFit: view.autoFit });
  useLayoutEffect(() => { actions.current = { zoom, fit, measureFloor, autoFit: view.autoFit }; });
  // 片段拖长时保持原比例。全片则随元数据到齐重新适配。
  useLayoutEffect(() => { actions.current.measureFloor(); }, [opt.duration]);
  const total = saved ? opt.duration : 0;
  useLayoutEffect(() => {
    if (!saved || actions.current.autoFit) actions.current.fit();
  }, [active, clipId, saved, total]);
  useTimelineEvents(scroll, actions, !!saved, active);
  return { pps: view.pps, zoom, fit, atMin: !active || view.pps <= floor + 1e-9 };
}

function useTimelineEvents(scroll: Options['scroll'], actions: RefObject<{
  zoom: (factor: number, x: number) => void; fit: () => void; measureFloor: () => void; autoFit: boolean;
}>, global: boolean, active: boolean): void {
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !active) return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      actions.current.measureFloor();
      if (actions.current.autoFit) actions.current.fit();
    });
    observer.observe(el);
    const wheel = (event: WheelEvent): void => {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1;
      const delta = event.deltaY * unit;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        actions.current.zoom(Math.exp(-delta * 0.0015), event.clientX);
      } else if ((global || event.shiftKey) && Math.abs(event.deltaY) > Math.abs(event.deltaX)
          && el.scrollWidth > el.clientWidth + 1) {
        event.preventDefault();
        el.scrollLeft += delta;
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', wheel);
    };
  }, [scroll, actions, global, active]);
}
