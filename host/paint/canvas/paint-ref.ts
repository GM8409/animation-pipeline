// M3-09 参考图的换算（纯函数，不碰 DOM、不读 store）
//
// 口径与 draw `refimage.js` 的**用途**一致（底图按定标缩放、压在部件之下、跟随缩放平移），
// 字段不同：draw 的 `bh/cx/hip` 建立在"世界单位 = 头高"上，本工程世界单位是像素
// （素材盒就是像素、`unit` 全是 1），照抄会让定标后的图只有一两个像素大。这里直接存
// `world = (imagePx - (x0, y0)) * scale`。
import type { Box } from '../../../contract/types.ts';
import type { ProjectRef } from '../../../contract/schema/index.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import type { PaintCal, PaintRefView } from './paint-ref-types.ts';

/** draw `refFitRect`：未定标时按视口 86% 居中预览。 */
const REF_FIT = 0.86;
/** draw `calClick`：脚底离头顶不到 8 px 算点错；`applyCal` 再要求身高 ≥ 10。 */
const CAL_MIN_GAP = 8;
const CAL_MIN_BODY = 10;

interface RefFit {
  readonly s: number;
  readonly x: number;
  readonly y: number;
}

export function refFitRect(iw: number, ih: number, width: number, height: number): RefFit {
  const s = Math.min((width * REF_FIT) / Math.max(iw, 1), (height * REF_FIT) / Math.max(ih, 1));
  return { s, x: (width - iw * s) / 2, y: (height - ih * s) / 2 };
}

/** 定标后的世界矩形（画布世界坐标，像素）。 */
export function refWorldRect(ref: ProjectRef, iw: number, ih: number): Box {
  return { x: -ref.x0 * ref.scale, y: -ref.y0 * ref.scale, w: iw * ref.scale, h: ih * ref.scale };
}

interface RefSize {
  readonly iw: number;
  readonly ih: number;
  readonly width: number;
  readonly height: number;
}

/** 图像像素 → 画布屏幕像素（未定标按 `refFitRect`；定标按世界映射再过视图）。 */
export function imageToScreen(ref: ProjectRef | null, cam: Viewport, size: RefSize, image: { readonly x: number; readonly y: number }): { x: number; y: number } {
  if (ref !== null && ref.calibrated) {
    return { x: (image.x - ref.x0) * ref.scale * cam.scale + cam.ox, y: (image.y - ref.y0) * ref.scale * cam.scale + cam.oy };
  }
  const fit = refFitRect(size.iw, size.ih, size.width, size.height);
  return { x: fit.x + image.x * fit.s, y: fit.y + image.y * fit.s };
}

/**
 * 世界坐标的点 → 图像像素（定标时用它的逆；未定标用预览矩形）。
 *
 * draw 的 `canvasToImage` 同一件事：定标前后点在同一屏位置，必须换算到同一张图上，
 * 否则"重新定标"会以刚算出来的结果为基准跑偏。
 */
export function imagePxOf(ref: ProjectRef | null, cam: Viewport, size: RefSize, world: { readonly x: number; readonly y: number }): { x: number; y: number } {
  if (ref !== null && ref.calibrated) return { x: world.x / ref.scale + ref.x0, y: world.y / ref.scale + ref.y0 };
  const fit = refFitRect(size.iw, size.ih, size.width, size.height);
  const sx = world.x * cam.scale + cam.ox;
  const sy = world.y * cam.scale + cam.oy;
  return { x: (sx - fit.x) / fit.s, y: (sy - fit.y) / fit.s };
}

/**
 * 定标进行中：这一点交给参考图，返回 true 让画布别再走选择 / 拖动。
 *
 * 换算用**图像像素**（不是世界）：draw 的 `calClick` 也先 `canvasToImage` 再存，
 * 这样换缩放 / 重新定标都还在同一张图的同一处。
 */
export function calClickIn(view: PaintRefView, cam: Viewport, size: { readonly width: number; readonly height: number }, world: { readonly x: number; readonly y: number }): boolean {
  if (view.cal === null) return false;
  const image = imagePxOf(view.ref, cam, { iw: view.w, ih: view.h, width: size.width, height: size.height }, world);
  view.onCalAt(image);
  return true;
}

/**
 * 三线定标的一步（纯状态机）：头顶 → 脚底 → 中线。
 *
 * 返回 `rejected`（脚底离头顶太近，重点）与 `done`（第三点，交给调用方换算 + 写盘）；
 * 第三点不管成败都结束会话——draw 的 `applyCal` 失败也是 `state.cal = null`。
 */
export function nextCalStep(
  cal: PaintCal,
  image: { readonly x: number; readonly y: number },
): { readonly cal: PaintCal | null; readonly rejected: boolean; readonly done: { readonly top: number; readonly bottom: number; readonly center: number } | null } {
  if (cal.step === 'top') return { cal: { ...cal, step: 'bottom', top: image.y }, rejected: false, done: null };
  if (cal.step === 'bottom') {
    if (cal.top !== null && Math.abs(image.y - cal.top) < CAL_MIN_GAP) return { cal, rejected: true, done: null };
    return { cal: { ...cal, step: 'center', bottom: image.y }, rejected: false, done: null };
  }
  return { cal: null, rejected: false, done: { top: cal.top ?? image.y, bottom: cal.bottom ?? image.y, center: image.x } };
}

/**
 * 三次点击结果 + 素材包围盒 → 定标结果。
 *
 * `scale = 包围盒高 / 身高`：图上的身高对齐到当前素材的身高；中线/脚底分别对齐包围盒的
 * 中线/底边。没有部件可对齐时退 1:1（头顶落世界原点）——空白素材也能先摆好图。
 */
export function calFromClicks(bbox: Box | null, clicks: { readonly top: number; readonly bottom: number; readonly center: number }): Pick<ProjectRef, 'scale' | 'x0' | 'y0'> | null {
  const top = Math.min(clicks.top, clicks.bottom);
  const bottom = Math.max(clicks.top, clicks.bottom);
  const bh = bottom - top;
  if (bh < CAL_MIN_BODY) return null;
  if (bbox === null || bbox.h <= 0) return { scale: 1, x0: clicks.center, y0: top };
  const scale = bbox.h / bh;
  return { scale, x0: clicks.center - (bbox.x + bbox.w / 2) / scale, y0: bottom - (bbox.y + bbox.h) / scale };
}
