// 从参考图按几何静息范围抠出纹理位图：换算世界盒 → 图像像素 → 裁切 PNG → 上传到 `media/tex/`。
// 形状轮廓由渲染期三角网裁剪完成，所以这里只裁外接矩形；位图按 `texture.rect` 铺回几何静息坐标。
import type { Box } from '../../../contract/types.ts';
import type { ProjectRef } from '../../../contract/schema/index.ts';
import type { Viewport } from '../../viewport.ts';
import type { ShapeTextureOf } from '../../../runtime/interpreters/fig-texture.ts';
import { imagePxOf, refLayerImagePx } from '../canvas/paint-ref.ts';
import type { RefLayerData } from '../../../contract/schema/fig-layer.ts';
import { uploadTexture } from './paint-ref-apply.ts';

export interface CanvasViewSnapshot {
  readonly cam: Viewport;
  readonly width: number;
  readonly height: number;
}

/** 参考图纹理来源：位图 + 原图尺寸 + 世界坐标 → 图像像素映射（参考图层按 box 算，旧 project.ref 按定标 / 预览算）。 */
export interface RefTextureSource {
  readonly img: CanvasImageSource | null;
  readonly w: number;
  readonly h: number;
  readonly map: (world: { readonly x: number; readonly y: number }, view: CanvasViewSnapshot) => { x: number; y: number };
}

/** 参考图层（proto.layers 里的 kind:'ref'）→ 纹理来源。 */
export function refLayerTextureSource(layer: RefLayerData, img: CanvasImageSource | null): RefTextureSource {
  return {
    img,
    w: layer.w,
    h: layer.h,
    map: (world) => refLayerImagePx(layer, world),
  };
}

/** 旧工程级 `project.ref` → 纹理来源（只读兼容）。 */
export function legacyRefTextureSource(ref: ProjectRef, img: CanvasImageSource | null, w: number, h: number): RefTextureSource {
  return {
    img,
    w,
    h,
    map: (world, view) => imagePxOf(ref, view.cam, { iw: w, ih: h, width: view.width, height: view.height }, world),
  };
}

export interface ExtractedTexture {
  readonly texture: ShapeTextureOf | null;
  readonly error: string | null;
}

function blobOf(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') { resolve(null); return; }
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

/** 按当前参考图摆放与画布视角，把 `box`（静息世界坐标）覆盖的参考图区域裁出来当纹理。 */
export async function extractRefTexture(
  source: RefTextureSource,
  view: CanvasViewSnapshot | null,
  box: Box,
): Promise<ExtractedTexture> {
  if (source.img === null || source.w <= 0 || source.h <= 0) {
    return { texture: null, error: '还没有参考图：先在「参考图」坞添加一张图片' };
  }
  if (view === null) return { texture: null, error: '画布视角尚未就绪' };
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ].map((pt) => source.map(pt, view));
  const x0 = Math.min(...corners.map((pt) => pt.x));
  const x1 = Math.max(...corners.map((pt) => pt.x));
  const y0 = Math.min(...corners.map((pt) => pt.y));
  const y1 = Math.max(...corners.map((pt) => pt.y));
  const sx0 = Math.max(0, x0); const sy0 = Math.max(0, y0);
  const sx1 = Math.min(source.w, x1); const sy1 = Math.min(source.h, y1);
  const sw = sx1 - sx0; const sh = sy1 - sy0;
  if (sw < 1 || sh < 1) {
    return { texture: null, error: '这件几何不在参考图覆盖范围内，没抠到纹理' };
  }
  // 小图最多放大 2× 让贴图在放大时不太糊；大图直接按源像素，整体封顶 2048。
  const up = Math.min(2, 1024 / Math.max(sw, sh, 1));
  const scale = Math.max(1, up);
  const cw = Math.min(2048, Math.max(2, Math.round(sw * scale)));
  const ch = Math.min(2048, Math.max(2, Math.round(sh * scale)));
  if (typeof document === 'undefined') return { texture: null, error: '当前环境不能创建纹理画布' };
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return { texture: null, error: '当前环境拿不到 2D 画布' };
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.img, sx0, sy0, sw, sh, 0, 0, cw, ch);
  const blob = await blobOf(canvas);
  if (blob === null) return { texture: null, error: '纹理 PNG 编码失败' };
  const uploaded = await uploadTexture(blob);
  if (uploaded.path === null) return { texture: null, error: uploaded.error ?? '纹理上传失败' };
  // 裁切可能只覆盖参考图的一部分：贴图矩形跟着缩到交集，超出参考图的区域不被拉伸。
  const ix = x1 - x0; const iy = y1 - y0;
  const fx0 = ix === 0 ? 0 : (sx0 - x0) / ix;
  const fx1 = ix === 0 ? 1 : (sx1 - x0) / ix;
  const fy0 = iy === 0 ? 0 : (sy0 - y0) / iy;
  const fy1 = iy === 0 ? 1 : (sy1 - y0) / iy;
  const rect = { x: box.x + box.w * fx0, y: box.y + box.h * fy0, w: box.w * (fx1 - fx0), h: box.h * (fy1 - fy0) };
  return { texture: { src: uploaded.path, rect }, error: null };
}