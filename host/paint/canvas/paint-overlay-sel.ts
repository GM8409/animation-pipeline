// 多选 / 框选的两块"选择观感"：整组 OBB + 旋转柄、空白拖出来的虚线框。
//
// 与 `paint-overlay.ts` 分开只为把导出数压回 8 以内；同样只吃世界坐标与视图。
import type { Viewport } from '../../viewport.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import { drawHandles, drawRotateHandle } from './paint-overlay.ts';
import { groupObbOf, obbHandleOf, rotatableOf } from './paint-canvas-rotate.ts';
import { obbScaleHandlesOf } from './paint-canvas-scale.ts';
import type { Obb } from './paint-canvas-rotate.ts';
import { partHandlesOf } from './paint-geom.ts';
import { rigObbOf, rigScopeOf } from './paint-rig.ts';

/** 对象态选中观感：多选 = 整组 OBB + 旋转柄；单块 = OBB 虚线框 + 四角把手；骨多选 = 骨树框。 */
export function drawObjectSelection(
  ctx: CanvasRenderingContext2D,
  view: CanvasProto,
  part: string | null,
  parts: readonly string[],
  cam: Viewport,
  selBones: readonly string[] = [],
): void {
  if (selBones.length > 0 && parts.length === 0 && part === null) {
    const obb = rigObbOf(view, rigScopeOf(view, selBones));
    if (obb !== null) drawGroupSelection(ctx, obb, cam, true);
  }
  if (parts.length > 1) {
    const obb = groupObbOf(view, parts);
    if (obb !== null) drawGroupSelection(ctx, obb, cam, rotatableOf(view, parts));
    return;
  }
  const obb = part === null ? null : groupObbOf(view, [part]);
  if (obb !== null) {
    drawObbBox(ctx, obb, cam);
    if (rotatableOf(view, [part!])) {
      const handle = obbHandleOf(obb, cam);
      drawRotateHandle(ctx, handle.top, handle.knob, handle.radius, cam);
    }
  }
  const handles = part === null ? null : partHandlesOf(view, part);
  if (handles !== null) drawHandles(ctx, [...handles.corners, ...handles.sides], cam);
}

/** 多选整组：虚线 OBB + 8 个方柄（等比缩放）+ 顶部旋转柄（draw 的组框只有整组柄，不给单块把手）。 */
export function drawGroupSelection(ctx: CanvasRenderingContext2D, obb: Obb, cam: Viewport, canRotate: boolean): void {
  drawObbBox(ctx, obb, cam);
  if (!canRotate) return;
  drawHandles(ctx, obbScaleHandlesOf(obb), cam);
  const handle = obbHandleOf(obb, cam);
  drawRotateHandle(ctx, handle.top, handle.knob, handle.radius, cam);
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
  ctx.fillStyle = 'rgba(77,134,200,.08)';
  ctx.strokeStyle = 'rgba(77,134,200,.95)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  ctx.restore();
}

/** 带朝向的虚线框：把 ctx 转到框轴上再画矩形，避免手算四条边。 */
function drawObbBox(ctx: CanvasRenderingContext2D, obb: Obb, cam: Viewport): void {
  ctx.save();
  ctx.translate(obb.cx * cam.scale + cam.ox, obb.cy * cam.scale + cam.oy);
  ctx.rotate((obb.rot * Math.PI) / 180);
  ctx.strokeStyle = 'rgba(77,134,200,.95)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(-obb.hw * cam.scale, -obb.hh * cam.scale, obb.hw * 2 * cam.scale, obb.hh * 2 * cam.scale);
  // 尺寸标注（稿子 01 的 "420×236"）：跟着框转，压在框下沿外面
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(231,237,245,.72)';
  ctx.font = '11px ui-sans-serif, system-ui, "Microsoft YaHei UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`${Math.round(obb.hw * 2)} × ${Math.round(obb.hh * 2)}`, 0, obb.hh * cam.scale + 6);
  ctx.restore();
}

