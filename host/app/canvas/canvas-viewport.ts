// 视图两个键鼠动作：滚轮以指针为锚缩放；双击 = 适配窗口。
//
// 滚轮不做锚点的话，滚一下画面就往左上飞；双击把整块输出塞回画布，留 16px 边。
import type { Stage } from '../../../runtime/render.ts';
import type { Island, RenderOpts } from './island.ts';
import { toCanvasPoint } from './interact.ts';
import type { Viewport } from '../../viewport.ts';
import { fitTo, zoomAt } from '../../viewport.ts';

export interface ViewportSlots {
  readonly island: () => Island | null;
  readonly view: { current: Viewport };
  readonly chrome: (wanted?: number) => RenderOpts;
  readonly stage: Stage;
}

/** 滚轮：以指针为锚缩放（不做锚点的话，滚一下画面就往左上飞）。 */
export function makeWheelHandler(slots: ViewportSlots): (event: WheelEvent) => void {
  return (event) => {
    const island = slots.island();
    if (island === null) return;
    event.preventDefault();
    const point = toCanvasPoint(island.canvas, event);
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    slots.view.current = zoomAt(slots.view.current, factor, point.x, point.y);
    island.render(island.t(), slots.chrome());
  };
}

/** 双击 = 适配窗口（把整块输出塞回画布，留 16px 边）。 */
export function makeFitHandler(slots: ViewportSlots): () => void {
  return () => {
    const island = slots.island();
    if (island === null) return;
    slots.view.current = fitTo(island.canvas.width, island.canvas.height, slots.stage.project.output.w, slots.stage.project.output.h);
    island.render(island.t(), slots.chrome());
  };
}
