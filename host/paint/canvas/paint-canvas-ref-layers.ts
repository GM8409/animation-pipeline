// 参考图在画布上的绘制：旧工程级底图（只读兼容）+ proto.layers 里的参考图层 + 选中框/手柄 + 待定框定预览。
// 全部压在实例之前画（底图通道），不进 proto.parts / 剪辑区。
import type { Box } from '../../../contract/types.ts';
import type { Viewport } from '../../viewport.ts';
import type { PaintRefLayerImage, PaintRefView, RefDragState } from './paint-ref-types.ts';
import { drawRefImage } from './paint-canvas-ref.ts';

const ACCENT = 'rgba(132,176,240,.95)';
const ACCENT_SOFT = 'rgba(132,176,240,.55)';

interface ScreenPoint { readonly x: number; readonly y: number }

function screenOf(box: Box, cam: Viewport): { x: number; y: number; w: number; h: number } {
  return { x: box.x * cam.scale + cam.ox, y: box.y * cam.scale + cam.oy, w: box.w * cam.scale, h: box.h * cam.scale };
}

function strokeDashed(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, color: string, lineWidth: number): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function drawImageInBox(ctx: CanvasRenderingContext2D, img: CanvasImageSource, ref: PaintRefLayerImage['layer']['ref'], box: Box, cam: Viewport, alpha: number): void {
  if (alpha <= 0 || box.w <= 0 || box.h <= 0) return;
  const iw = img instanceof HTMLImageElement && img.naturalWidth > 0 ? img.naturalWidth : ref.w;
  const ih = img instanceof HTMLImageElement && img.naturalHeight > 0 ? img.naturalHeight : ref.h;
  const crop = ref.crop ?? { x: 0, y: 0, w: ref.w, h: ref.h };
  const sx = (crop.x / ref.w) * iw;
  const sy = (crop.y / ref.h) * ih;
  const sw = (crop.w / ref.w) * iw;
  const sh = (crop.h / ref.h) * ih;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cam.ox, cam.oy);
  ctx.scale(cam.scale, cam.scale);
  ctx.drawImage(img, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
  ctx.restore();
}

function drawCornerHandles(ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }): void {
  const s = 7;
  const pts: ScreenPoint[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  ctx.save();
  ctx.fillStyle = '#eef3fa';
  ctx.strokeStyle = '#26303c';
  ctx.lineWidth = 1;
  for (const pt of pts) {
    ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
    ctx.strokeRect(pt.x - s / 2 + 0.5, pt.y - s / 2 + 0.5, s - 1, s - 1);
  }
  ctx.restore();
}

function pendingPreviewBox(w: number, h: number, cam: Viewport, width: number, height: number): Box {
  const fitScale = Math.min((width * 0.62) / Math.max(w, 1), (height * 0.62) / Math.max(h, 1)) / cam.scale;
  const bw = w * fitScale;
  const bh = h * fitScale;
  const cx = (width / 2 - cam.ox) / cam.scale;
  const cy = (height / 2 - cam.oy) / cam.scale;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}

function drawRefLayers(
  ctx: CanvasRenderingContext2D,
  view: PaintRefView,
  drag: RefDragState | null,
  cam: Viewport,
): void {
  for (const item of view.layers) {
    const { layer } = item;
    if (layer.visible === false) continue;
    const live = drag !== null && drag.kind !== 'place' && drag.layerId === layer.id ? drag.box : layer.ref.box;
    drawImageInBox(ctx, item.img, layer.ref, live, cam, layer.opacity ?? 1);
    if (view.activeLayerId !== layer.id) continue;
    const rect = screenOf(live, cam);
    strokeDashed(ctx, rect, layer.locked === true ? ACCENT_SOFT : ACCENT, 1.2);
    if (layer.locked !== true) drawCornerHandles(ctx, rect);
  }
}

function drawPending(
  ctx: CanvasRenderingContext2D,
  view: PaintRefView,
  drag: RefDragState | null,
  cam: Viewport,
  width: number,
  height: number,
): void {
  const pending = view.pending;
  if (pending === null) return;
  const dragging = drag !== null && drag.kind === 'place';
  const box = dragging ? drag.box : pendingPreviewBox(pending.w, pending.h, cam, width, height);
  if (box.w > 0 && box.h > 0) {
    const ref = { src: '', w: pending.w, h: pending.h, box };
    drawImageInBox(ctx, pending.img, ref, box, cam, dragging ? 0.55 : 0.38);
    strokeDashed(ctx, screenOf(box, cam), ACCENT, 1.4);
  }
  ctx.save();
  ctx.font = '12px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(222,232,244,.9)';
  ctx.fillText('拖出虚线框放置参考图（Esc 取消）', 12, height - 12);
  ctx.restore();
}

/** 画布底图通道：旧工程级参考图 → 参考图层 → 选中框 → 待定框定。 */
export function drawPaintRefs(
  ctx: CanvasRenderingContext2D,
  view: PaintRefView,
  drag: RefDragState | null,
  cam: Viewport,
  width: number,
  height: number,
): void {
  if (view.legacy !== null && view.legacy.img !== null) {
    drawRefImage(ctx, {
      ref: view.legacy.ref,
      img: view.legacy.img,
      natural: { w: view.legacy.w, h: view.legacy.h },
      cam,
      width,
      height,
      show: true,
      alpha: 0.45,
    });
  }
  drawRefLayers(ctx, view, drag, cam);
  drawPending(ctx, view, drag, cam, width, height);
}