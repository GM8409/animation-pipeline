// @vitest-environment happy-dom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tickStepFor, ticksOf } from '../../host/clip/clip-scale.ts';
import { keySnapTargets, snapKeyTime } from '../../host/clip/clip-drag.ts';
import { visibleTicks } from '../../host/clip/TimelineTicks.tsx';
import { useTimelineZoom, zoomLeft, type TimelineView } from '../../host/clip/useTimelineZoom.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('长时间轴', () => {
  it('缩放按指针、可见播放头、视口中心依次定位，扣除左侧留白', () => {
    expect(zoomLeft(100, 600, 10, 20, 200, 25, 310)).toBe(500);
    expect(zoomLeft(100, 600, 10, 20, 200, 25)).toBe(350);
    expect(zoomLeft(100, 600, 10, 20, 200, 95)).toBe(490);
    expect(zoomLeft(0, 600, 10, 5, 200, 25, 310)).toBe(0);
  });

  it('按视口生成刻度，跨窗口保持原点，最后一屏补上非整步片尾', () => {
    const step = tickStepFor(360);
    const end = 3600.1234;
    const ticks = visibleTicks(end, 360, step, 720000, 1024);
    expect(ticks.length).toBeLessThan(40);
    expect(ticks).toContain(2000.25);
    expect(ticks).not.toContain(0);
    expect(visibleTicks(end, 360, step, 1295000, 1024).at(-1)).toBe(end);
    expect(tickStepFor(0.02) * 0.02).toBeGreaterThanOrEqual(56);
  });

  it('拖动时仅检查吸附半径内的标尺，保持全量搜索的结果和顺序', () => {
    expect(ticksOf(3600.02, 0.25, 3599.9, 3601)).toEqual([3600, 3600.02]);
    const all = keySnapTargets(1.1234, 3598, 3600, 0.25);
    for (const raw of [0.01, 1500.12, 2511.1416, 3444.61, 3597.994]) {
      const at = raw + 1.1234;
      const near = keySnapTargets(1.1234, 3598, 3600, 0.25, at - 0.016, at + 0.016);
      expect(snapKeyTime(raw, near, 400)).toBe(snapKeyTime(raw, all, 400));
    }
  });
});

describe('全片视图的挂载与缩放', () => {
  let host: HTMLDivElement;
  let root: Root;
  let saved: { current: TimelineView };

  function Track({ duration }: { duration: number }) {
    const scroll = useRef<HTMLDivElement>(null);
    const { pps, fit } = useTimelineZoom({ scroll, saved, duration, playhead: 0, min: 0.5, max: 360 });
    if (!duration) return null;
    return (
      <div ref={el => {
        scroll.current = el;
        if (el) Object.defineProperty(el, 'clientWidth', { value: 920, configurable: true });
      }} onClick={fit} data-pps={pps} />
    );
  }

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    saved = { current: { pps: null, scrollLeft: 0, autoFit: true } };
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('先空后载入，长片可适配，连续小滚量累积，切回后保留位置', () => {
    act(() => root.render(<Track duration={0} />));
    act(() => root.render(<Track duration={3600} />));
    const track = host.querySelector('div')!;
    expect(saved.current.pps).toBe(0.25);
    act(() => {
      for (let i = 0; i < 4; i++) {
        // happy-dom 的 WheelEvent 没有初始化 MouseEvent 的修饰键和坐标。
        const event = new WheelEvent('wheel', { deltaY: -1 });
        Object.defineProperties(event, { ctrlKey: { value: true }, clientX: { value: 410 } });
        track.dispatchEvent(event);
      }
    });
    expect(saved.current.pps).toBeCloseTo(0.25 * Math.exp(0.006), 8);
    expect(track.scrollLeft).toBeCloseTo(400 * Math.expm1(0.006), 5);
    const left = track.scrollLeft;
    act(() => root.render(null));
    act(() => root.render(<Track duration={3600} />));
    const restored = host.querySelector('div')!;
    expect(restored.scrollLeft).toBe(left);
    act(() => restored.click());
    expect(saved.current).toEqual({ pps: 0.25, autoFit: true, scrollLeft: 0 });
  });
});
