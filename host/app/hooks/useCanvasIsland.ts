// 挂孤岛：只随 stage 换（换工程 = 换素材，画布必须重建）。
//
// 指针三件事在这里一并挂上——不能在子组件的 effect 里挂：React 的子 effect 先于父执行，
// 那时 island 还没建出来（第一版就是这么写的，点了没反应）。
import { useEffect } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { perf } from '../../perf.ts';
import { timelineStore } from '../state.ts';
import { createIsland } from '../canvas/island.ts';
import type { Island, RenderOpts } from '../canvas/island.ts';
import type { Pt } from '../canvas/interact.ts';
import type { DragState } from '../canvas/drag.ts';
import type { Viewport } from '../canvas/view.ts';
import type { PointerHandlers } from '../canvas/pointer.ts';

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

export function useCanvasIsland(slots: CanvasIslandSlots): void {
  useEffect(() => {
    const host = slots.host.current;
    if (host === null) return;
    const island = createIsland({
      container: host,
      width: slots.stage.project.output.w,
      height: slots.stage.project.output.h,
      stage: slots.stage,
    });
    slots.island.current = island;
    perf().mounts += 1;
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
    return () => {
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
