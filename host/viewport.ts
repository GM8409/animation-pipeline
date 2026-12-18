// B7b · 画布视图（缩放 / 平移 / 适配）：**编辑器怎么看**，不是片子怎么拍
//
// 与 `cam` 的分界：`cam` 是片子里的镜头（写进文件、进基线、影响输出）；
// 这里是"人此刻怎么凑近看"，只活在会话里，绝不落盘、绝不进 `frame`。
//
// 坐标系只有一套：画布像素。世界 → 画布由 `screenBoxOf` 给出，视图变换在它之后再乘一次，
// 所以命中与浮层用的是同一条链（分开算就会"框在这儿、点不中"）。
//
// 为什么在 host 根而不是某一页的 canvas/ 下：剪辑页与绘画台都要缩放/平移/适配，
// 放在 app 里就等于让 paint 反过来 import app（同级的两个页面之间不该有方向）。
// 这里是"两页共用的看法"，不归任何一页——所以它在 host 根，跟 commands / perf 并列。
import type { Box } from '../contract/types.ts';

export interface Viewport {
  /** 1 = 画布像素与输出像素 1:1。 */
  readonly scale: number;
  /** 画布像素平移（在缩放之后叠加）。 */
  readonly ox: number;
  readonly oy: number;
}

export const IDENTITY: Viewport = { scale: 1, ox: 0, oy: 0 };
/** 缩放下限/上限：再小看不清字，再大只剩一个色块。 */
export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;

const clampScale = (scale: number): number => Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);

/** 一个画布像素盒 → 视图之后的画布像素盒。 */
export function applyView(box: Box, view: Viewport): Box {
  return {
    x: box.x * view.scale + view.ox,
    y: box.y * view.scale + view.oy,
    w: box.w * view.scale,
    h: box.h * view.scale,
  };
}

/** 画布像素 → 视图之前的画布像素（命中的逆运算）。 */
export function unapplyPoint(x: number, y: number, view: Viewport): { x: number; y: number } {
  return { x: (x - view.ox) / view.scale, y: (y - view.oy) / view.scale };
}

/**
 * 以指针为锚缩放：`(px,py)` 下面那个像素在缩放前后必须停在同一处。
 * 不做锚点的缩放（只改 `scale`）会让视图往左上角跑，人会觉得"滚一下画面就飞了"。
 * `limit` 默认沿用剪辑页的 MIN/MAX；传 `null` = 不夹（draw 绘画台滚轮缩放无层级限制）。
 */
export function zoomAt(
  view: Viewport,
  factor: number,
  px: number,
  py: number,
  limit: { readonly min: number; readonly max: number } | null = { min: MIN_SCALE, max: MAX_SCALE },
): Viewport {
  const raw = view.scale * factor;
  const scale = limit === null ? raw : Math.min(Math.max(raw, limit.min), limit.max);
  if (!Number.isFinite(scale) || scale <= 0 || scale === view.scale) return view;
  const world = unapplyPoint(px, py, view);
  return { scale, ox: px - world.x * scale, oy: py - world.y * scale };
}

export function panBy(view: Viewport, dx: number, dy: number): Viewport {
  if (dx === 0 && dy === 0) return view;
  return { ...view, ox: view.ox + dx, oy: view.oy + dy };
}

/**
 * 适配窗口：把 `out`（输出的宽高，例如 1920×1080）整块塞进画布，留 `pad` 像素边。
 * 不放大超过 1（小输出塞进大画布时保持像素级清晰，而不是糊成一片）。
 */
export function fitTo(canvasW: number, canvasH: number, outW: number, outH: number, pad = 16): Viewport {
  if (canvasW <= 0 || canvasH <= 0 || outW <= 0 || outH <= 0) return IDENTITY;
  const scale = clampScale(Math.min((canvasW - pad * 2) / outW, (canvasH - pad * 2) / outH, 1));
  return { scale, ox: (canvasW - outW * scale) / 2, oy: (canvasH - outH * scale) / 2 };
}
