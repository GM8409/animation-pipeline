// B3b · 命中与选中（arch-4 风险 3：这里一旦读 React state，A7 就没了）
//
// 所以这个文件里**没有 store、没有 React**：只收 `stage` / `t` / 画布坐标，
// 返回"点到了谁"。选中是谁的事，由壳决定（壳有 dispatch）。
//
// 命中判据用 `screenBoxOf`（runtime 已经把"世界盒 → 画布像素"做完），
// 不在这里再写一遍取景数学——两份变换一定会漂。
import type { Stage } from '../../../runtime/render.ts';
import { frameAt, screenBoxOf } from '../../../runtime/render.ts';

export interface Pt {
  readonly x: number;
  readonly y: number;
}

/**
 * 画布像素坐标 → 实例 id。
 *
 * 顺序是**绘制顺序的逆**：后画的盖住先画的。B3 没有 z 次序（B8 才有），
 * 等 `z` 进来，这里改成按 z 排序，而不是按 `frame.instances` 的下标。
 */
export function pickAt(stage: Stage, t: number, point: Pt): string | null {
  const frame = frameAt(stage, t);
  for (let index = frame.instances.length - 1; index >= 0; index -= 1) {
    const view = frame.instances[index];
    if (view === undefined || view.alpha <= 0.01) continue;
    const box = screenBoxOf(stage, t, view.box);
    if (point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) {
      return view.id;
    }
  }
  return null;
}

/** 鼠标事件 → 画布坐标（考虑 CSS 缩放：画布像素尺寸与显示尺寸常常不等）。 */
export function toCanvasPoint(canvas: HTMLCanvasElement, event: { clientX: number; clientY: number }): Pt {
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width === 0 ? 1 : canvas.width / rect.width;
  const scaleY = rect.height === 0 ? 1 : canvas.height / rect.height;
  return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
}
