// 创建几何的预览层：圆形拖框的虚线椭圆、线 / 多边形的折线（多边形轻填）。
// 与 `paint-overlay.ts` 分开只为导出数不超 8；都只吃世界坐标与视图，不读 proto。
import type { Viewport } from '../../viewport.ts';

export function drawEllipsePreview(
  ctx: CanvasRenderingContext2D,
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
  cam: Viewport,
): void {
  const cx = ((a.x + b.x) / 2) * cam.scale + cam.ox;
  const cy = ((a.y + b.y) / 2) * cam.scale + cam.oy;
  const rx = (Math.abs(b.x - a.x) / 2) * cam.scale;
  const ry = (Math.abs(b.y - a.y) / 2) * cam.scale;
  ctx.save();
  ctx.strokeStyle = 'rgba(226,100,77,.9)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawPolyPreview(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  closed: boolean,
  cam: Viewport,
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(226,100,77,.9)';
  ctx.fillStyle = 'rgba(226,100,77,.10)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  points.forEach((point, i) => {
    const x = point.x * cam.scale + cam.ox;
    const y = point.y * cam.scale + cam.oy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (closed && points.length > 2) ctx.closePath();
  ctx.stroke();
  if (closed && points.length > 2) ctx.fill();
  ctx.restore();
}

/** 骨链预览：draw `render.js:1450-1465` 的橙色虚线 + 白点，末点用悬停点当活头。 */
export function drawBonePreview(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  cam: Viewport,
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = '#ffce6e';
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  points.forEach((point, i) => {
    const x = point.x * cam.scale + cam.ox;
    const y = point.y * cam.scale + cam.oy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  for (const point of points) {
    ctx.beginPath();
    ctx.arc(point.x * cam.scale + cam.ox, point.y * cam.scale + cam.oy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 逐点草稿已落点的小白点（与骨链预览同观感）；活头（hover）不算顶点，不画。 */
export function drawDraftDots(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  cam: Viewport,
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#1b2029';
  ctx.lineWidth = 1;
  for (const point of points) {
    ctx.beginPath();
    ctx.arc(point.x * cam.scale + cam.ox, point.y * cam.scale + cam.oy, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** 吸附指示：draw `render.js:1552` 的 7px 空心圆，颜色同为 `#ffce6e`。 */
export function drawSnapMark(
  ctx: CanvasRenderingContext2D,
  point: { readonly x: number; readonly y: number },
  cam: Viewport,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(point.x * cam.scale + cam.ox, point.y * cam.scale + cam.oy, 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffce6e';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}
