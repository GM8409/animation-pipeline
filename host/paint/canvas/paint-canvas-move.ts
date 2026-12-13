// 对象态拖动（一块 / 整组）与指针坐标的纯函数：只算盒，不碰 React 状态。
//
// 从 `PaintCanvas.tsx` 按"数据面"切出来：画布只留 ref 与事件顺序，算式都在这里。
import type { Box } from '../../../contract/types.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import { offsetBox, withBoxes } from './paint-canvas-geom.ts';
import { toLocal } from './paint-geom.ts';

export type MoveBoxes = readonly { readonly id: string; readonly box: Box }[];

/** 画布内指针 → 素材局部坐标（画布被 CSS 缩放过：先换到画布像素，再过视图）。 */
export function canvasLocalOf(
  el: HTMLCanvasElement,
  event: { readonly clientX: number; readonly clientY: number },
  cam: Viewport,
): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  const x = ((event.clientX - rect.left) * el.width) / rect.width;
  const y = ((event.clientY - rect.top) * el.height) / rect.height;
  return toLocal(x, y, cam);
}

/** 整组拖动预览：把每块原盒按 dx / dy 平移后套到 proto 上。 */
export function movedProto(proto: CanvasProto, drag: { readonly boxes: MoveBoxes; readonly dx: number; readonly dy: number }): CanvasProto {
  return withBoxes(proto, drag.boxes.map((item) => ({ id: item.id, box: offsetBox(item.box, drag.dx, drag.dy) })));
}

/** 整组拖动抬手要落盘的盒（与预览同一份算式）。 */
export function movedBoxes(drag: { readonly boxes: MoveBoxes; readonly dx: number; readonly dy: number }): MoveBoxes {
  return drag.boxes.map((item) => ({ id: item.id, box: offsetBox(item.box, drag.dx, drag.dy) }));
}

/** 指针 → 画布局部坐标（画布被 CSS 缩放过，要先换算）；没有元素 / 视口时返回 null。 */
export function eventLocalOf(
  el: HTMLCanvasElement | null,
  cam: Viewport | null,
  event: { readonly clientX: number; readonly clientY: number },
): { x: number; y: number } | null {
  return el === null || cam === null ? null : canvasLocalOf(el, event, cam);
}
