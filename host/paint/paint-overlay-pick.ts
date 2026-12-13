// 超级选择的悬停框：部件按整组 OBB 画绿色虚线；骨按段画粗虚线 + 两端关节。
//
// 只吃世界几何与视图，不读选择集；画布决定 hot 是谁，这里只负责"看起来能点"。
import type { Viewport } from '../app/canvas/view.ts';
import type { Stick } from '../../runtime/bones.ts';
import type { Obb } from './paint-canvas-rotate.ts';

const GREEN = 'rgba(143,227,162,.95)';

/** 部件组框：跟 draw 的 `drawExtraPick` 同色同虚线；没有 OBB 时什么也不画。 */
export function drawSuperPickBox(ctx: CanvasRenderingContext2D, obb: Obb | null, cam: Viewport): void {
  if (obb === null) return;
  ctx.save();
  ctx.translate(obb.cx * cam.scale + cam.ox, obb.cy * cam.scale + cam.oy);
  ctx.rotate((obb.rot * Math.PI) / 180);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(-obb.hw * cam.scale, -obb.hh * cam.scale, obb.hw * 2 * cam.scale, obb.hh * 2 * cam.scale);
  ctx.restore();
}

/** 骨候选：绿色加粗虚线盖住骨段，两端关节画实心点。 */
export function drawSuperPickBone(ctx: CanvasRenderingContext2D, stick: Stick | null, cam: Viewport): void {
  if (stick === null) return;
  ctx.save();
  ctx.strokeStyle = GREEN;
  ctx.fillStyle = GREEN;
  ctx.lineWidth = 3;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(stick.x1 * cam.scale + cam.ox, stick.y1 * cam.scale + cam.oy);
  ctx.lineTo(stick.x2 * cam.scale + cam.ox, stick.y2 * cam.scale + cam.oy);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [x, y] of [[stick.x1, stick.y1], [stick.x2, stick.y2]] as const) {
    ctx.beginPath();
    ctx.arc(x * cam.scale + cam.ox, y * cam.scale + cam.oy, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
