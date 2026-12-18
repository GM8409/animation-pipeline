// 挂孤岛：只随 stage 换（换工程 = 换素材，画布必须重建）。
//
// 指针三件事在这里一并挂上——不能在子组件的 effect 里挂：React 的子 effect 先于父执行，
// 那时 island 还没建出来（第一版就是这么写的，点了没反应）。
//
// 2026-12-17：画布不再只是输出尺寸的小框，而是铺满整个右侧区域（绘画台同款）。
// canvas 像素尺寸 = 宿主 CSS 尺寸 × dpr；初始视图按输出比例适配到"避开右侧坞与底部时间轴"的
// 空白区（左侧留白 / 顶部工具条下方一点）。宿主尺寸变化时跟着 resize 并重新适配。
import { useEffect } from 'react';
import type { Box } from '@contract/types.ts';
import type { Stage } from '@runtime/render.ts';
import { perf } from '@host/perf.ts';
import { timelineStore } from '@app/state.ts';
import { createIsland } from '@app/canvas/island.ts';
import type { Island, RenderOpts } from '@app/canvas/island.ts';
import type { Pt } from '@app/canvas/interact.ts';
import type { DragState } from '@app/canvas/drag.ts';
import type { Viewport } from '@host/viewport.ts';
import type { PointerHandlers } from '@app/canvas/pointer.ts';

export interface CanvasIslandSlots {
  readonly host: { current: HTMLDivElement | null };
  readonly island: { current: Island | null };
  readonly drag: { current: DragState | null };
  readonly bandStart: { current: Pt | null };
  readonly band: { current: Box | null };
  readonly view: { current: Viewport };
  readonly pan: { current: Pt | null };
  readonly down: { current: (event: PointerEvent) => void };
  readonly move: { current: (event: PointerEvent) => void };
  readonly up: { current: (event: PointerEvent) => void };
  readonly wheel: { current: (event: WheelEvent) => void };
  readonly fit: { current: () => void };
  readonly pointer: PointerHandlers;
  readonly chrome: (wanted?: number) => RenderOpts;
  readonly stage: Stage;
}

/** 右侧悬浮坞占 300 + 12 边距，底部时间轴占 ~200 + 12；适配时把它们让出去。 */
const PAD = { left: 28, top: 60, right: 336, bottom: 236 } as const;

function fitViewFor(host: HTMLElement, width: number, height: number, outW: number, outH: number): Viewport {
  const cssW = Math.max(1, host.clientWidth);
  const k = width / cssW; // 1 CSS px 对应的画布像素（dpr）
  const availW = Math.max(120 * k, width - (PAD.left + PAD.right) * k);
  const availH = Math.max(120 * k, height - (PAD.top + PAD.bottom) * k);
  const scale = Math.min(availW / outW, availH / outH);
  const w = outW * scale;
  const h = outH * scale;
  return {
    scale,
    ox: PAD.left * k + (availW - w) / 2,
    oy: PAD.top * k + (availH - h) / 2,
  };
}

export function useCanvasIsland(slots: CanvasIslandSlots): void {
  useEffect(() => {
    const host = slots.host.current;
    if (host === null) return;
    const stage = slots.stage;
    const dprOf = (): number => Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
    const measure = (): { readonly w: number; readonly h: number } => {
      const rect = host.getBoundingClientRect();
      const k = dprOf();
      return { w: Math.max(1, Math.round(rect.width * k)), h: Math.max(1, Math.round(rect.height * k)) };
    };
    const fitNow = (w: number, h: number): void => {
      slots.view.current = fitViewFor(host, w, h, stage.project.output.w, stage.project.output.h);
    };
    const s0 = measure();
    const island = createIsland({ container: host, width: s0.w, height: s0.h, stage });
    slots.island.current = island;
    perf().mounts += 1;
    fitNow(s0.w, s0.h);
    // 首帧的 t 必须取孤岛自己的 t（就是 `?t=` 那个）：写死 0 会让"跳转后静止"的画布
    // 停在入场 0 帧——t=0 正是 appear 的 alpha=0，看起来就是一块全黑（B8d3 撞过一次）。
    const t0 = timelineStore.get().t;
    island.render(t0, slots.chrome(t0));

    const down = (event: PointerEvent): void => slots.down.current(event);
    const move = (event: PointerEvent): void => slots.move.current(event);
    const up = (event: PointerEvent): void => slots.up.current(event);
    const wheel = (event: WheelEvent): void => slots.wheel.current(event);
    const double = (): void => slots.fit.current();
    island.canvas.addEventListener('pointerdown', down);
    island.canvas.addEventListener('pointermove', move);
    island.canvas.addEventListener('pointerup', up);
    // `passive: false`：要 preventDefault 拦住页面滚动，否则滚轮滚的是整个壳。
    island.canvas.addEventListener('wheel', wheel, { passive: false });
    island.canvas.addEventListener('dblclick', double);

    const onResize = (): void => {
      const s = measure();
      if (s.w === island.canvas.width && s.h === island.canvas.height) return;
      island.resize(s.w, s.h);
      fitNow(s.w, s.h);
      island.render(island.t(), slots.chrome());
    };
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      ro.observe(host);
    } else {
      window.addEventListener('resize', onResize);
    }
    return () => {
      if (ro !== null) ro.disconnect();
      else window.removeEventListener('resize', onResize);
      island.canvas.removeEventListener('pointerdown', down);
      island.canvas.removeEventListener('pointermove', move);
      island.canvas.removeEventListener('pointerup', up);
      island.canvas.removeEventListener('wheel', wheel);
      island.canvas.removeEventListener('dblclick', double);
      island.destroy();
      slots.island.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 读的是最新 store，不参与依赖
  }, [slots.stage]);
}