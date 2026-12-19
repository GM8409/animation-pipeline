// M3-09 参考图的换算（纯函数，不碰 DOM、不读 store）
//
// 口径与 draw `refimage.js` 的**用途**一致（底图按定标缩放、压在部件之下、跟随缩放平移），
// 字段不同：draw 的 `bh/cx/hip` 建立在"世界单位 = 头高"上，本工程世界单位是像素
// （素材盒就是像素、`unit` 全是 1），照抄会让定标后的图只有一两个像素大。这里直接存
// `world = (imagePx - (x0, y0)) * scale`。
import type { Box } from '../../../contract/types.ts';
import type { ProjectRef } from '../../../contract/schema/index.ts';
import type { RefLayerData } from '../../../contract/schema/fig-layer.ts';
import type { Viewport } from '../../viewport.ts';
import type { PaintCal, RefCorner } from './paint-ref-types.ts';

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

/** 参考图层映射：世界坐标 → 原图像素（crop 缺省整张图；框内按比例拉伸）。 */
export function refLayerImagePx(ref: Pick<RefLayerData, 'box' | 'crop' | 'w' | 'h'>, world: { readonly x: number; readonly y: number }): { x: number; y: number } {
  const crop = ref.crop ?? { x: 0, y: 0, w: ref.w, h: ref.h };
  return {
    x: crop.x + ((world.x - ref.box.x) / ref.box.w) * crop.w,
    y: crop.y + ((world.y - ref.box.y) / ref.box.h) * crop.h,
  };
}

/** 两点拖出的世界框（自动归一左上 / 右下）。 */
export function refBoxFromPoints(a: { readonly x: number; readonly y: number }, b: { readonly x: number; readonly y: number }): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x, b.x) - x, h: Math.max(a.y, b.y) - y };
}

/** 平移参考框（世界位移）。 */
export function moveRefBox(box0: Box, dx: number, dy: number): Box {
  return { ...box0, x: box0.x + dx, y: box0.y + dy };
}

/** 拖角缩放：对角固定；宽高至少 min（世界单位，调用方按画布缩放折算）。 */
export function resizeRefBox(box0: Box, corner: RefCorner, world: { readonly x: number; readonly y: number }, min: number): Box {
  let x0 = box0.x;
  let y0 = box0.y;
  let x1 = box0.x + box0.w;
  let y1 = box0.y + box0.h;
  if (corner === 'nw' || corner === 'sw') x0 = Math.min(world.x, x1 - min);
  else x1 = Math.max(world.x, x0 + min);
  if (corner === 'nw' || corner === 'ne') y0 = Math.min(world.y, y1 - min);
  else y1 = Math.max(world.y, y0 + min);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** 世界点落在参考框哪个角的手柄上（tolerance 为世界单位；最近者优先）。 */
export function refCornerAt(box: Box, world: { readonly x: number; readonly y: number }, tolerance: number): RefCorner | null {
  const corners: [RefCorner, number, number][] = [
    ['nw', box.x, box.y],
    ['ne', box.x + box.w, box.y],
    ['se', box.x + box.w, box.y + box.h],
    ['sw', box.x, box.y + box.h],
  ];
  let best: RefCorner | null = null;
  let bestD = tolerance;
  for (const [corner, x, y] of corners) {
    const d = Math.hypot(world.x - x, world.y - y);
    if (d <= bestD) { best = corner; bestD = d; }
  }
  return best;
}

/** 世界点是否在参考框内（pad 为额外世界容差，用于点框边缘选中）。 */
export function inRefBox(box: Box, world: { readonly x: number; readonly y: number }, pad: number): boolean {
  return world.x >= box.x - pad && world.x <= box.x + box.w + pad && world.y >= box.y - pad && world.y <= box.y + box.h + pad;
}
