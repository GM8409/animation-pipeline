// 对象态拖动（一块 / 整组）与指针坐标的纯函数：只算盒，不碰 React 状态。
//
// 从 `PaintCanvas.tsx` 按"数据面"切出来：画布只留 ref 与事件顺序，算式都在这里。
import type { Box } from '../../../contract/types.ts';
import type { Viewport } from '../../viewport.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import { offsetBox, withBoxes } from './paint-canvas-geom.ts';
import { toLocal } from './paint-geom.ts';

export type MoveBoxes = readonly { readonly id: string; readonly box: Box }[];

interface MoveStep {
  readonly boxes: MoveBoxes;
  readonly dx: number;
  readonly dy: number;
  readonly unit?: number;
}

/** 几何存静息原型空间：世界位移直接除 unit 加到盒上，与绑定骨朝向无关。 */
export function movedBoxes(drag: MoveStep): MoveBoxes {
  const unit = drag.unit ?? 1;
  const lx = drag.dx / unit;
  const ly = drag.dy / unit;
  return drag.boxes.map((item) => ({ id: item.id, box: offsetBox(item.box, lx, ly) }));
}

/** 画布内指针 → 素材局部坐标（画布被 CSS 缩放过：先换到画布像素，再过视图）。 */
export function canvasLocalOf(
  el: HTMLCanvasElement,
  event: { readonly clientX: number; readonly clientY: number },
  cam: Viewport,
): { x: number; y: number } {
  // 视图与命中都按 CSS px：客户端坐标减 CSS 矩形原点即可，不乘后备缓冲比例。
  const rect = el.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  return toLocal(x, y, cam);
}

/** 整组拖动预览：每块静息原型盒直接按世界位移除 unit 平移后套到 proto 上。 */
export function movedProto(proto: CanvasProto, drag: MoveStep): CanvasProto {
  return withBoxes(proto, movedBoxes(drag));
}

/** 指针 → 画布局部坐标（画布被 CSS 缩放过，要先换算）；没有元素 / 视口时返回 null。 */
export function eventLocalOf(
  el: HTMLCanvasElement | null,
  cam: Viewport | null,
  event: { readonly clientX: number; readonly clientY: number },
): { x: number; y: number } | null {
  return el === null || cam === null ? null : canvasLocalOf(el, event, cam);
}
