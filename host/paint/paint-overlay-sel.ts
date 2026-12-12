// 多选 / 框选的两块"选择观感"：其余成员的细框、空白拖出来的虚线框。
//
// 与 `paint-overlay.ts` 分开只为把导出数压回 8 以内；同样只吃世界坐标与视图。
import type { Box } from '../../contract/types.ts';
import type { Viewport } from '../app/canvas/view.ts';

/** 多选时其余成员的细框：只提示"这块也选了"，把手只在单块时给。 */
export function drawPartBoxThin(ctx: CanvasRenderingContext2D, box: Box | null, cam: Viewport): void {
  if (box === null) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,209,102,.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(box.x * cam.scale + cam.ox, box.y * cam.scale + cam.oy, box.w * cam.scale, box.h * cam.scale);
  ctx.restore();
}

/** 空白框选：世界坐标的起止点，画成屏幕空间虚线框。 */
export function drawMarquee(
  ctx: CanvasRenderingContext2D,
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
  cam: Viewport,
): void {
  const x1 = a.x * cam.scale + cam.ox;
  const y1 = a.y * cam.scale + cam.oy;
  const x2 = b.x * cam.scale + cam.ox;
  const y2 = b.y * cam.scale + cam.oy;
  ctx.save();
  ctx.fillStyle = 'rgba(255,209,102,.06)';
  ctx.strokeStyle = 'rgba(255,209,102,.85)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  ctx.restore();
}
