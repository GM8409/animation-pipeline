// B8k · 绘画台的叠加层：骨链 / 选中框 / 拖角把手 / 矩形预览 / 编辑态的点
//
// 从 `PaintCanvas.tsx` 按"画在几何之上的东西"切出来：它们只吃世界坐标与视图，
// 不读 proto、不写盘。画布继续管命中与拖拽，文件也不会顶到 400 行。
import type { Stick } from '../../runtime/bones.ts';
import type { Box } from '../../contract/types.ts';
import type { Viewport } from '../app/canvas/view.ts';

/** 骨链叠在素材上：选中的骨（多选时全部）加粗变亮（draw 骨架态里"选中的骨"就是这个观感）。 */
export function drawSticks(ctx: CanvasRenderingContext2D, sticks: readonly Stick[], cam: Viewport, bones: readonly string[]): void {
  for (const stick of sticks) {
    const on = bones.includes(stick.id);
    const x1 = stick.x1 * cam.scale + cam.ox;
    const y1 = stick.y1 * cam.scale + cam.oy;
    const x2 = stick.x2 * cam.scale + cam.ox;
    const y2 = stick.y2 * cam.scale + cam.oy;
    ctx.beginPath();
    ctx.strokeStyle = on ? '#ffd166' : '#39d98a';
    // 画布内部分辨率是工程输出尺寸（这里 1920×1080），显示时被 CSS 缩到几百像素：
    // 线宽按"显示后还要看得见"给（2.5 / 4），否则骨链会缩成半像素。
    ctx.lineWidth = on ? 4 : 2.5;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = on ? '#ffd166' : '#2a8a5c';
    ctx.arc(x1, y1, on ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 组旋转柄：顶边中点伸出的细线 + 小圆（draw 的 `rotateHandlePos` 观感）。 */
export function drawRotateHandle(
  ctx: CanvasRenderingContext2D,
  top: { readonly x: number; readonly y: number },
  knob: { readonly x: number; readonly y: number },
  radius: number,
  cam: Viewport,
): void {
  const tx = top.x * cam.scale + cam.ox;
  const ty = top.y * cam.scale + cam.oy;
  const kx = knob.x * cam.scale + cam.ox;
  const ky = knob.y * cam.scale + cam.oy;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,206,110,.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(kx, ky);
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#141821';
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 1.4;
  ctx.arc(kx, ky, Math.max(3, radius * cam.scale), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** 对象态的选中框：虚线，不挡几何（draw 对象态选中一块形状时的观感）。 */
export function drawPartBox(ctx: CanvasRenderingContext2D, box: Box | null, cam: Viewport): void {
  if (box === null) return;
  ctx.save();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(box.x * cam.scale + cam.ox, box.y * cam.scale + cam.oy, box.w * cam.scale, box.h * cam.scale);
  ctx.restore();
}

/** 对象态选中一块时的四个拖角把手：8px 实心方块，比虚线框显眼（draw 的 shape 把手同形）。 */
export function drawHandles(ctx: CanvasRenderingContext2D, corners: readonly { readonly x: number; readonly y: number }[], cam: Viewport): void {
  ctx.save();
  ctx.fillStyle = '#ffd166';
  ctx.strokeStyle = '#0b0b0f';
  ctx.lineWidth = 1;
  for (const point of corners) {
    const x = point.x * cam.scale + cam.ox;
    const y = point.y * cam.scale + cam.oy;
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.strokeRect(x - 4, y - 4, 8, 8);
  }
  ctx.restore();
}

/** 矩形工具拖到一半的预览：屏幕空间虚线框，抬手才写 proto。 */
export function drawRectPreview(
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
  ctx.fillStyle = 'rgba(226,100,77,.10)';
  ctx.strokeStyle = 'rgba(226,100,77,.9)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  ctx.restore();
}

/** 编辑态的点：每个点一个小圆；选中的那个放大变黄（draw 编辑态的点选观感）。 */
export function drawPoints(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  selected: number | null,
  cam: Viewport,
  extra: number | null = null,
): void {
  ctx.save();
  ctx.lineWidth = 1.2;
  points.forEach((point, index) => {
    const x = point.x * cam.scale + cam.ox;
    const y = point.y * cam.scale + cam.oy;
    const on = index === selected || index === extra;
    ctx.beginPath();
    ctx.fillStyle = on ? '#ffd166' : '#7fb6e0';
    ctx.strokeStyle = '#0b0b0f';
    ctx.arc(x, y, on ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

/** 编辑态选中的边：在几何上面压一条黄粗线（点仍照画，用来对照端点）。 */
export function drawEdgePick(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  edge: readonly [number, number],
  cam: Viewport,
): void {
  const a = points[edge[0]];
  const b = points[edge[1]];
  if (a === undefined || b === undefined) return;
  ctx.save();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(a.x * cam.scale + cam.ox, a.y * cam.scale + cam.oy);
  ctx.lineTo(b.x * cam.scale + cam.ox, b.y * cam.scale + cam.oy);
  ctx.stroke();
  ctx.restore();
}

/** 编辑态选中的面：even-odd 半透明黄填充 + 描边；洞按 even-odd 空出来。 */
export function drawFacePick(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  face: { readonly loop: readonly number[]; readonly holes?: readonly (readonly number[])[] },
  cam: Viewport,
): void {
  ctx.save();
  ctx.beginPath();
  for (const ring of [face.loop, ...(face.holes ?? [])]) {
    ring.forEach((index, i) => {
      const point = points[index];
      if (point === undefined) return;
      const x = point.x * cam.scale + cam.ox;
      const y = point.y * cam.scale + cam.oy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  ctx.fillStyle = 'rgba(255,209,102,.22)';
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.fill('evenodd');
  ctx.stroke();
  ctx.restore();
}
