// M3-09 参考图的画：底图压在部件之下（draw `paint()` 里 `drawRef` 在实例之前）。
//
// 与 `backdrop.ts` 的分工：那里是网格/坐标轴（纯装饰），这里是作者放进工程的图；
// 两者都在"实例之前"画，所以都只被绘画台调用，剪辑页不共享。
import type { ProjectRef } from '../../../contract/schema/index.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import { imageToScreen, refFitRect, refWorldRect } from './paint-ref.ts';
import type { PaintCal } from './paint-ref-types.ts';

export interface RefDrawOptions {
  readonly ref: ProjectRef | null;
  readonly img: CanvasImageSource | null;
  readonly natural: { readonly w: number; readonly h: number };
  readonly cam: Viewport;
  readonly width: number;
  readonly height: number;
  /** 坞里的"显示"勾选。 */
  readonly show: boolean;
  /** 0–1（坞里是 0–100 的百分比）。 */
  readonly alpha: number;
}

export function drawRefImage(ctx: CanvasRenderingContext2D, options: RefDrawOptions): void {
  const { ref, img, natural, cam, width, height, show, alpha } = options;
  if (!show || img === null || natural.w <= 0 || natural.h <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (ref !== null && ref.calibrated) {
    const rect = refWorldRect(ref, natural.w, natural.h);
    ctx.translate(cam.ox, cam.oy);
    ctx.scale(cam.scale, cam.scale);
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
  } else {
    const fit = refFitRect(natural.w, natural.h, width, height);
    ctx.drawImage(img, fit.x, fit.y, natural.w * fit.s, natural.h * fit.s);
  }
  ctx.restore();
}

/**
 * 定标中的三条虚线（draw `drawCalLines`：头顶绿、脚底橙、中线蓝）+ 左下角提示。
 *
 * 位置按图像像素存、再走 `imageToScreen`：定标前后（尤其重新定标）线都贴在刚点的那张图的位置上。
 */
export function drawCalLines(
  ctx: CanvasRenderingContext2D,
  options: RefDrawOptions & {
    readonly cal: PaintCal;
  },
): void {
  const { ref, cam, natural, width, height, cal } = options;
  const size = { iw: natural.w, ih: natural.h, width, height };
  const at = (image: { x: number; y: number }): { x: number; y: number } => imageToScreen(ref, cam, size, image);
  const across = (imageY: number, color: string): void => {
    const y = at({ x: 0, y: imageY }).y;
    ctx.strokeStyle = color;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  };
  ctx.save();
  ctx.lineWidth = 1;
  if (cal.top !== null) across(cal.top, 'rgba(120,220,160,.9)');
  if (cal.bottom !== null) across(cal.bottom, 'rgba(230,150,110,.9)');
  if (cal.center !== null) {
    const x = at({ x: cal.center, y: 0 }).x;
    ctx.strokeStyle = 'rgba(120,170,230,.9)';
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.font = '12px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(220,230,240,.85)';
  const hint = cal.step === 'top' ? '定标 1/3：点头顶位置' : cal.step === 'bottom' ? '定标 2/3：点脚底位置' : '定标 3/3：点身体中线';
  ctx.fillText(hint, 10, height - 10);
  ctx.restore();
}
