// B8k · 绘画台的叠加层：骨链 / 选中框 / 拖角把手 / 矩形预览 / 编辑态的点
//
// 从 `PaintCanvas.tsx` 按"画在几何之上的东西"切出来：它们只吃世界坐标与视图，
// 不读 proto、不写盘。画布继续管命中与拖拽，文件也不会顶到 400 行。
import type { Stick } from '../../../runtime/bones.ts';
import type { Box } from '../../../contract/types.ts';
import type { Viewport } from '../../viewport.ts';

/**
 * 骨链叠在素材上：选中的骨（多选时全部）加粗变亮。
 * `dimOthers` = draw 的 `brushView`（归点笔刷真激活）：非选中骨压到 12% 透明，别抢刷点视线；
 * 平时（编辑 · 骨未开笔刷 / 对象态 / 骨架态）整树不透明。
 * 线色沿用 pipeline 既有绿骨板：选中琥珀 `#ffd166`，其余绿 `#39d98a`；深色描边打底照 draw。
 */
export function drawSticks(
  ctx: CanvasRenderingContext2D,
  sticks: readonly Stick[],
  cam: Viewport,
  bones: readonly string[],
  dimOthers = false,
): void {
  for (const stick of sticks) {
    const on = bones.includes(stick.id);
    const x1 = stick.x1 * cam.scale + cam.ox;
    const y1 = stick.y1 * cam.scale + cam.oy;
    const x2 = stick.x2 * cam.scale + cam.ox;
    const y2 = stick.y2 * cam.scale + cam.oy;
    ctx.save();
    if (dimOthers && !on) ctx.globalAlpha = 0.12;
    // 深色描边打底：骨段压在任何图形上都能看清（draw `drawSkeletonOverlay` 描边档）。
    ctx.strokeStyle = 'rgba(12,15,20,.55)';
    ctx.lineWidth = (on ? 3 : 2) + 2.4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    // 骨段本体：选中琥珀，其余绿。
    ctx.strokeStyle = on ? '#ffd166' : '#39d98a';
    ctx.lineWidth = on ? 4 : 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    // 两端关节圆点（起点是父、末端接子）。
    const joint = (x: number, y: number): void => {
      ctx.beginPath();
      ctx.fillStyle = on ? '#ffd166' : '#2a8a5c';
      ctx.arc(x, y, on ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#12151b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    joint(x1, y1);
    joint(x2, y2);
    ctx.restore();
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

/** 对象态选中一块时的四个拖角把手：8px 实心方块，比虚线框显眼（draw 的 shape 把手同形）。 */
export function drawHandles(ctx: CanvasRenderingContext2D, corners: readonly { readonly x: number; readonly y: number }[], cam: Viewport): void {
  ctx.save();
  // 把手与选择框用同一个 accent 蓝：和"吸附/创建"的暖黄分开，选中的东西一眼是一组
  ctx.fillStyle = '#4d86c8';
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

/** 编辑态的点：每个点一个小圆；选中的那个放大变黄（照 draw `editGeometry` 的半径 / 色）。 */
export function drawPoints(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  selected: number | null,
  cam: Viewport,
  extra: number | null = null,
  more: readonly number[] = [],
): void {
  const picked = new Set<number>(more);
  if (selected !== null) picked.add(selected);
  if (extra !== null) picked.add(extra);
  ctx.save();
  ctx.lineWidth = 1.2;
  points.forEach((point, index) => {
    const x = point.x * cam.scale + cam.ox;
    const y = point.y * cam.scale + cam.oy;
    const on = picked.has(index);
    ctx.beginPath();
    ctx.fillStyle = on ? '#ffce6e' : '#eef2f7';
    ctx.strokeStyle = on ? '#1b2029' : '#1b2029';
    ctx.arc(x, y, on ? 4.8 : 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * 编辑态轮廓 + 边高亮（照 draw `editGeometry`：不自调色）：
 * 全部边 `rgba(120,170,230,.45)` 1px 打底；选中边 `rgba(255,206,110,.95)` 1.6px 压上。
 */
export function drawEdgesOutline(
  ctx: CanvasRenderingContext2D,
  points: readonly { readonly x: number; readonly y: number }[],
  edges: readonly (readonly [number, number])[],
  selected: ReadonlySet<number>,
  cam: Viewport,
): void {
  ctx.save();
  for (const [a, b] of edges) {
    const pa = points[a];
    const pb = points[b];
    if (pa === undefined || pb === undefined) continue;
    const on = selected.has(a) && selected.has(b);
    ctx.strokeStyle = on ? 'rgba(255,206,110,.95)' : 'rgba(120,170,230,.45)';
    ctx.lineWidth = on ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(pa.x * cam.scale + cam.ox, pa.y * cam.scale + cam.oy);
    ctx.lineTo(pb.x * cam.scale + cam.ox, pb.y * cam.scale + cam.oy);
    ctx.stroke();
  }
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
