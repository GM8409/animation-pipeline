// 2D Canvas 的纹理网格绘制：静息纹理 / 手绘按三角形仿射映射到蒙皮后的点。
//
// 性能要点（姿态拖动每帧都会走这里，192 面小图形也会被放大成明显卡顿）：
// 1. 静息合成底图（位图 + 手绘层）按 `restPoints` 身份缓存，姿态变化只换 destPoints，不重建离屏 canvas；
// 2. 每个三角形只 drawImage 自己纹理包围盒那一小块（带抗锯齿余量），不再每面重画整张底图；
// 3. 像素密度按 `want * 1.15` 留余量分档，弯曲时包围盒略变不反复重建。
import type { TexturePaintSpec } from '../../../contract/types.ts';

/** 资产路径 → 已加载位图；绘画台按素材里的纹理路径预加载后传进来。 */
export type TextureResolver = (src: string) => CanvasImageSource | null;

type Point = readonly [number, number];

interface Offscreen {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
}

interface BaseCache {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  image: CanvasImageSource | null;
  src: string | undefined;
  rect: readonly [number, number, number, number] | null;
  bounds: readonly [number, number, number, number];
  strokes: unknown;
  tw: number;
  th: number;
  k: number;
}

const baseCache = new WeakMap<readonly Point[], BaseCache>();
let layerScratch: Offscreen | null = null;

function makeCanvas(width: number, height: number): Offscreen | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  return ctx === null ? null : { canvas, ctx };
}

function rectOf(spec: TexturePaintSpec): readonly [number, number, number, number] | null {
  const r = spec.rect;
  return r === undefined ? null : [r.x, r.y, r.w, r.h];
}

function sameContent(entry: BaseCache, image: CanvasImageSource | null, spec: TexturePaintSpec): boolean {
  if (entry.image !== image || entry.src !== spec.src || entry.strokes !== spec.strokes) return false;
  const b = spec.bounds;
  if (entry.bounds[0] !== b.x || entry.bounds[1] !== b.y || entry.bounds[2] !== b.w || entry.bounds[3] !== b.h) return false;
  const r = rectOf(spec);
  const cached = entry.rect;
  if (r === null || cached === null) return r === cached;
  return r[0] === cached[0] && r[1] === cached[1] && r[2] === cached[2] && r[3] === cached[3];
}

function acquireLayer(tw: number, th: number): Offscreen | null {
  if (layerScratch === null) layerScratch = makeCanvas(tw, th);
  const layer = layerScratch;
  if (layer === null) return null;
  if (layer.canvas.width !== tw) layer.canvas.width = tw;
  if (layer.canvas.height !== th) layer.canvas.height = th;
  const lctx = layer.ctx;
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.clearRect(0, 0, tw, th);
  return layer;
}

/** 重建静息合成底图（位图在下，手绘单独一层叠在上面：橡皮只挖手绘自己的颜料）。 */
function rebuildBase(entry: BaseCache, image: CanvasImageSource | null, spec: TexturePaintSpec, tw: number, th: number, sx: number, sy: number): void {
  const b = spec.bounds;
  const tctx = entry.ctx;
  tctx.setTransform(1, 0, 0, 1, 0, 0);
  tctx.globalAlpha = 1;
  tctx.globalCompositeOperation = 'source-over';
  tctx.clearRect(0, 0, tw, th);
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  if (image !== null && spec.rect !== undefined) {
    const rect = spec.rect;
    tctx.drawImage(image, (rect.x - b.x) * sx, (rect.y - b.y) * sy, rect.w * sx, rect.h * sy);
  }
  const strokes = spec.strokes ?? [];
  if (strokes.length === 0) return;
  const layer = acquireLayer(tw, th);
  if (layer === null) return;
  const lctx = layer.ctx;
  lctx.setTransform(sx, 0, 0, sy, -b.x * sx, -b.y * sy);
  lctx.lineCap = 'round';
  lctx.lineJoin = 'round';
  for (const stroke of strokes) {
    lctx.globalCompositeOperation = stroke.erase === true ? 'destination-out' : 'source-over';
    lctx.globalAlpha = stroke.erase === true ? 1 : (stroke.alpha ?? 1);
    lctx.strokeStyle = stroke.erase === true ? '#000' : stroke.color;
    lctx.lineWidth = stroke.width;
    lctx.beginPath();
    const pts = stroke.points;
    if (pts.length > 0) {
      lctx.moveTo(pts[0]![0], pts[0]![1]);
      for (let i = 1; i < pts.length; i += 1) lctx.lineTo(pts[i]![0], pts[i]![1]);
      if (pts.every(([x, y]) => x === pts[0]![0] && y === pts[0]![1])) lctx.lineTo(pts[0]![0] + 0.001, pts[0]![1]);
      lctx.stroke();
    }
  }
  tctx.save();
  tctx.setTransform(1, 0, 0, 1, 0, 0);
  tctx.globalCompositeOperation = 'source-over';
  tctx.globalAlpha = 1;
  tctx.drawImage(layer.canvas, 0, 0);
  tctx.restore();
}

/** 保证当前 restPoints 有一张足够清晰的静息合成底图；内容/分辨率没变时直接复用。 */
function baseOf(restPoints: readonly Point[], image: CanvasImageSource | null, spec: TexturePaintSpec, needK: number, capK: number): BaseCache | null {
  const old = baseCache.get(restPoints);
  const same = old !== undefined && sameContent(old, image, spec);
  const satisfied = same && old.k >= needK - 1e-6;
  if (satisfied) return old;
  const b = spec.bounds;
  const margin = same ? Math.max(needK, old.k * 1.15) : needK * 1.15;
  const k = Math.max(1, Math.min(capK, margin));
  const tw = Math.min(2048, Math.max(2, Math.ceil(b.w * k)));
  const th = Math.min(2048, Math.max(2, Math.ceil(b.h * k)));
  let entry = old;
  if (entry === undefined) {
    const made = makeCanvas(tw, th);
    if (made === null) return null;
    entry = {
      canvas: made.canvas, ctx: made.ctx, image: null, src: undefined, rect: null,
      bounds: [NaN, NaN, NaN, NaN], strokes: undefined, tw, th, k,
    };
    baseCache.set(restPoints, entry);
  }
  if (entry.canvas.width !== tw) entry.canvas.width = tw;
  if (entry.canvas.height !== th) entry.canvas.height = th;
  const sx = tw / b.w;
  const sy = th / b.h;
  entry.image = image;
  entry.src = spec.src;
  entry.rect = rectOf(spec);
  entry.bounds = [b.x, b.y, b.w, b.h];
  entry.strokes = spec.strokes;
  entry.tw = tw;
  entry.th = th;
  entry.k = k;
  rebuildBase(entry, image, spec, tw, th, sx, sy);
  return entry;
}

/** 按变形后的屏幕像素定贴图分辨率，返回静息纹理底图与映射缩放。 */
function prepareTextureBase(
  ctx: CanvasRenderingContext2D,
  restPoints: readonly Point[],
  destPoints: readonly Point[],
  spec: TexturePaintSpec,
  image: CanvasImageSource | null,
  b: TexturePaintSpec['bounds'],
): { readonly base: NonNullable<ReturnType<typeof baseOf>>; readonly tw: number; readonly th: number; readonly sx: number; readonly sy: number; readonly pixelScale: number } | null {
  const bw = Math.max(b.w, 1e-9);
  const bh = Math.max(b.h, 1e-9);
  const m = ctx.getTransform();
  const pixelScale = Math.hypot(m.a, m.b) || 1;
  // 按变形后的屏幕像素定贴图分辨率：小坐标素材（1 单位≈整屏）也能拿到与屏幕 1:1 以上的清晰度。
  let dx0 = Infinity; let dx1 = -Infinity; let dy0 = Infinity; let dy1 = -Infinity;
  for (const p of destPoints) {
    dx0 = Math.min(dx0, p[0]); dx1 = Math.max(dx1, p[0]);
    dy0 = Math.min(dy0, p[1]); dy1 = Math.max(dy1, p[1]);
  }
  const destW = Number.isFinite(dx0) ? (dx1 - dx0) * pixelScale : 0;
  const destH = Number.isFinite(dy0) ? (dy1 - dy0) * pixelScale : 0;
  const want = Math.max(destW / bw, destH / bh) * 1.5;
  const capK = Math.max(1, Math.min(2048 / bw, 2048 / bh, Math.sqrt(2_500_000 / (bw * bh))));
  const needK = Math.max(1, Math.min(capK, want));
  const base = baseOf(restPoints, image, spec, needK, capK);
  if (base === null) return null;
  const { tw, th } = base;
  return { base, tw, th, sx: tw / bw, sy: th / bh, pixelScale };
}

/** 把静息纹理（位图 + 有序手绘）按三角形从静息点映射到变形后的点：clip 三角形 + 仿射 drawImage。 */
export function paintTexturedMesh(
  ctx: CanvasRenderingContext2D,
  cssScale: number,
  resolveTexture: TextureResolver,
  restPoints: readonly Point[],
  destPoints: readonly Point[],
  triangles: readonly (readonly [number, number, number])[],
  spec: TexturePaintSpec,
): void {
  const image = spec.src === undefined ? null : resolveTexture(spec.src);
  const strokes = spec.strokes ?? [];
  if (image === null && strokes.length === 0) return;
  const b = spec.bounds;
  const prepared = prepareTextureBase(ctx, restPoints, destPoints, spec, image, b);
  if (prepared === null) return;
  const { base, tw, th, sx, sy, pixelScale } = prepared;

  // 相邻三角形 clip 各自抗锯齿会露发丝缝：向外多盖 ~0.8 CSS px，后画的压住先画的。
  const pad = (0.8 * cssScale) / pixelScale;
  for (const [i0, i1, i2] of triangles) {
    const r0 = restPoints[i0]; const r1 = restPoints[i1]; const r2 = restPoints[i2];
    const d0 = destPoints[i0]; const d1 = destPoints[i1]; const d2 = destPoints[i2];
    if (r0 === undefined || r1 === undefined || r2 === undefined || d0 === undefined || d1 === undefined || d2 === undefined) continue;
    const u0 = (r0[0] - b.x) * sx; const v0 = (r0[1] - b.y) * sy;
    const u1 = (r1[0] - b.x) * sx; const v1 = (r1[1] - b.y) * sy;
    const u2 = (r2[0] - b.x) * sx; const v2 = (r2[1] - b.y) * sy;
    const denom = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (Math.abs(denom) < 1e-9) continue;
    const x1 = d1[0] - d0[0]; const y1 = d1[1] - d0[1];
    const x2 = d2[0] - d0[0]; const y2 = d2[1] - d0[1];
    const a = (x1 * (v2 - v0) - x2 * (v1 - v0)) / denom;
    const c = (x2 * (u1 - u0) - x1 * (u2 - u0)) / denom;
    const bb = (y1 * (v2 - v0) - y2 * (v1 - v0)) / denom;
    const dd = (y2 * (u1 - u0) - y1 * (u2 - u0)) / denom;
    const e = d0[0] - a * u0 - c * v0;
    const f = d0[1] - bb * u0 - dd * v0;
    const cx = (d0[0] + d1[0] + d2[0]) / 3;
    const cy = (d0[1] + d1[1] + d2[1]) / 3;
    const grow = (p: readonly [number, number]): [number, number] => {
      const dx = p[0] - cx; const dy = p[1] - cy;
      const len = Math.hypot(dx, dy);
      return len < 1e-9 ? [p[0], p[1]] : [p[0] + (dx / len) * pad, p[1] + (dy / len) * pad];
    };
    if (Math.abs((d1[0] - d0[0]) * (d2[1] - d0[1]) - (d2[0] - d0[0]) * (d1[1] - d0[1])) < 1e-9) continue;
    const q0 = grow(d0); const q1 = grow(d1); const q2 = grow(d2);
    // 用仿射逆变换把 clip 扩边后的三角形映回纹理坐标：包围盒恰好罩住它，弯曲压缩/拉伸时也不漏采样。
    const det = a * dd - bb * c;
    if (Math.abs(det) < 1e-12) continue;
    const texOf = (p: readonly [number, number]): [number, number] => {
      const qx = p[0] - e; const qy = p[1] - f;
      return [(dd * qx - c * qy) / det, (-bb * qx + a * qy) / det];
    };
    const t0 = texOf(q0); const t1 = texOf(q1); const t2 = texOf(q2);
    const ux0 = Math.max(0, Math.floor(Math.min(t0[0], t1[0], t2[0]) - 1));
    const uy0 = Math.max(0, Math.floor(Math.min(t0[1], t1[1], t2[1]) - 1));
    const ux1 = Math.min(tw, Math.ceil(Math.max(t0[0], t1[0], t2[0]) + 1));
    const uy1 = Math.min(th, Math.ceil(Math.max(t0[1], t1[1], t2[1]) + 1));
    if (ux1 <= ux0 || uy1 <= uy0) continue;
    const sw = ux1 - ux0;
    const sh = uy1 - uy0;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(q0[0], q0[1]);
    ctx.lineTo(q1[0], q1[1]);
    ctx.lineTo(q2[0], q2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, bb, c, dd, e, f);
    ctx.drawImage(base.canvas, ux0, uy0, sw, sh, ux0, uy0, sw, sh);
    ctx.restore();
  }
}