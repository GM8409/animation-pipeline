// 剪辑区底栏时间轴的纯算术 / 拖拽会话（照旧剪辑页的 timeline-geometry / track-session / use-track-* 迁入）。
//
// 新页的时间轴是"段内时刻"而不是全片世界时刻：ClipTimeline 自己持有当前段与 local，
// 所以这里不再需要 clipStart / live-t 旁路，也没有播放中逐帧跟滚动条那一段。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { RefObject } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import type { DragCommand } from '../../commands.ts';
import type { BehaviorPatch } from '../../app/patch.ts';
import type { TrackBehavior } from '../../components/widgets/BehaviorTrack.tsx';
import { localOfPointer } from '../../components/widgets/scrub.ts';

export interface ClipSpan {
  readonly id: string;
  readonly start: Secs;
  readonly duration: Secs;
}

/** 段的世界位置：`clip.duration` 一段接一段排（与旧剪辑页 spansOf 同一算法）。 */
export function spansOf(clips: readonly { readonly id: string; readonly duration: Secs }[]): ClipSpan[] {
  const spans: ClipSpan[] = [];
  let start = 0;
  for (const clip of clips) {
    spans.push({ id: clip.id, start, duration: clip.duration });
    start += clip.duration;
  }
  return spans;
}

/** 拖边界时的预览排布：只改某一段时长，后面的段起点顺延重排。 */
export function resizedSpansOf(spans: readonly ClipSpan[], id: string, duration: Secs): ClipSpan[] {
  const out: ClipSpan[] = [];
  let start = 0;
  for (const span of spans) {
    const next = span.id === id ? duration : span.duration;
    out.push({ id: span.id, start, duration: next });
    start += next;
  }
  return out;
}

const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60] as const;
const MIN_TICK_GAP = 44;

/** 按 px/s 挑刻度间隔：第一个满足"间隔 × px ≥ 44"的档位。 */
export function stepFor(pxPerSec: number): number {
  for (const step of STEPS) {
    if (step * pxPerSec >= MIN_TICK_GAP) return step;
  }
  return STEPS[STEPS.length - 1] ?? 60;
}

/** 轨道内容宽度：末尾留 16px，末刻度的标签不会被裁掉。 */
export function trackWidth(duration: number, pxPerSec: number): number {
  return duration * pxPerSec + 16;
}

/** 让播放头留在视野里：只在它跑出去时把滚动条挪到"居中"。 */
export function keepInView(box: HTMLElement | null, x: number): void {
  if (box === null) return;
  const margin = 24;
  const left = box.scrollLeft;
  const right = left + box.clientWidth;
  if (x >= left + margin && x <= right - margin) return;
  box.scrollLeft = Math.max(0, x - box.clientWidth / 2);
}

export interface TrackPreview {
  readonly bid: string;
  readonly at?: number;
  readonly dur?: number;
}

export function previewOf(command: DragCommand): TrackPreview {
  return command.type === 'drag.edge' ? { bid: command.bid, dur: command.dur } : { bid: command.bid, at: command.at };
}

export function patchOf(command: DragCommand): BehaviorPatch {
  return command.type === 'drag.edge' ? { dur: command.dur } : { at: command.at };
}

export function withPreview(behaviors: readonly TrackBehavior[], preview: TrackPreview | null): TrackBehavior[] {
  if (preview === null) return [...behaviors];
  return behaviors.map((behavior) =>
    preview.bid === behavior.bid ? { ...behavior, at: preview.at ?? behavior.at, dur: preview.dur ?? behavior.dur } : behavior,
  );
}

/** 点/拖轨道空白处 = 定位播放头；落在行为块上不抢。 */
export function trackHandlers(args: {
  readonly clip: Clip;
  readonly pxPerSec: number;
  readonly scrubbing: { current: boolean };
  readonly onSeek?: (local: number) => void;
  /** 当前段在整条时间轴上的起点像素：把全局指针位置换算成段内时刻。 */
  readonly offsetPx?: number;
  /** 换算后允许的最大时刻；不传时用 clip.duration（段内）；全时间轴传总时长即可从头跑到尾。 */
  readonly duration?: number;
}) {
  const { clip, pxPerSec, scrubbing, onSeek, offsetPx = 0, duration = clip.duration } = args;
  const seekAt = (event: PointerEvent<HTMLElement>): void => {
    const left = event.currentTarget.getBoundingClientRect().left;
    onSeek?.(localOfPointer(event.clientX - offsetPx, left, pxPerSec, duration));
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>): void => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-bid]') !== null) return;
      if (target.closest('.clip-block') !== null || target.closest('.clip-boundary') !== null || target.closest('.clip-tail') !== null) return;
      scrubbing.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      seekAt(event);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>): void => {
      if (scrubbing.current) seekAt(event);
    },
    onPointerUp: (): void => {
      scrubbing.current = false;
    },
    onPointerCancel: (): void => {
      scrubbing.current = false;
    },
  };
}

/** 刻度自适应：坞多宽，一秒就多长（夹在 60–240px/s）。只给初始缩放用一次，
 *  viewportWidth 是时间轴滚动区的内容宽度，用来保证轨道/刻度能一直铺到右端。 */
export function useTrackScale<T extends HTMLElement>(duration: number): {
  readonly boxRef: RefObject<T | null>;
  readonly fitPx: number | null;
  readonly viewportWidth: number;
} {
  const boxRef = useRef<T | null>(null);
  const [fitPx, setFitPx] = useState<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);

  useEffect(() => {
    const box = boxRef.current;
    if (box === null || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      // 内容区宽度 = clientWidth - 左右各 8px 内边距；末尾再留 16px 给刻度标签。
      const contentWidth = Math.max(0, box.clientWidth - 16);
      setViewportWidth(contentWidth);
      const width = contentWidth - 16;
      if (width <= 0 || duration <= 0) return;
      setFitPx(Math.min(240, Math.max(60, width / duration)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [duration]);

  return { boxRef, fitPx, viewportWidth };
}

const MIN_PX = 30;
const MAX_PX = 600;
const ZOOM_STEP = 1.25;

export function zoomed(current: number, dir: 1 | -1): number {
  const next = dir > 0 ? current * ZOOM_STEP : current / ZOOM_STEP;
  return Math.round(Math.min(MAX_PX, Math.max(MIN_PX, next)));
}

/** 时间轴滚轮：默认滚动模式（竖向溢出滚竖向，否则滚横向）；只有点开「滚轮：缩放」才缩放时间跨度。 */
export function useTimelineWheel(
  ref: RefObject<HTMLElement | null>,
  onZoom: (dir: 1 | -1, clientX: number) => void,
  enabled: boolean,
  zoomMode = false,
): void {
  useEffect(() => {
    const el = ref.current;
    if (el === null || !enabled) return;
    const onWheel = (event: WheelEvent): void => {
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        const dx = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        if (dx === 0) return;
        event.preventDefault();
        el.scrollLeft += dx;
        return;
      }
      if (event.deltaY === 0) return;
      if (!zoomMode) {
        // 滚动模式：有竖向溢出时交回浏览器原生竖向滚动；没有竖向溢出就把竖滚轮转成横向滚动。
        if (el.scrollHeight > el.clientHeight + 1) return;
        event.preventDefault();
        el.scrollLeft += event.deltaY;
        return;
      }
      event.preventDefault();
      onZoom(event.deltaY < 0 ? 1 : -1, event.clientX);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ref, onZoom, enabled, zoomMode]);
}

/** seek 之后把播放头拉回视野。 */
export function useTrackFollow(args: {
  readonly boxRef: RefObject<HTMLElement | null>;
  readonly localX: number;
}): void {
  const { boxRef, localX } = args;
  useEffect(() => {
    keepInView(boxRef.current, localX);
  }, [boxRef, localX]);
}