// 创建几何的预览总入口：按当前工具把拖框 / 折线 / 骨链 / 吸附点画出去。
//
// 分支只有"现在有没有草稿、草稿属于哪种工具"，形状本身仍由 `paint-create-overlay.ts`
// 的画法负责；这里不读 proto，也不改状态。
import type { Viewport } from '../../viewport.ts';
import { drawRectPreview } from './paint-overlay.ts';
import { drawBonePreview, drawDraftDots, drawEllipsePreview, drawPolyPreview, drawSnapMark } from './paint-create-overlay.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';
import type { PolyDraft, RectDraft } from './paint-create-draft.ts';

export function drawCreatePreview(
  ctx: CanvasRenderingContext2D,
  cam: Viewport,
  tool: PaintCreateTool | null,
  rect: RectDraft | null,
  poly: PolyDraft | null,
): void {
  if (rect !== null) {
    if (tool === 'circle') drawEllipsePreview(ctx, rect.a, rect.b, cam);
    else drawRectPreview(ctx, rect.a, rect.b, cam);
  }
  if (poly === null || poly.points.length === 0) return;
  const path = [...poly.points, ...(poly.hover === null ? [] : [poly.hover])];
  if (tool === 'bone') drawBonePreview(ctx, path, cam);
  else {
    drawDraftDots(ctx, poly.points, cam);
    drawPolyPreview(ctx, path, tool === 'poly', cam);
  }
  if (poly.snap !== null) drawSnapMark(ctx, poly.snap, cam);
}
