// B1c · `Raster` → 浏览器的 2D context 适配器（host 层唯一知道 canvas 的地方）
//
// 这一层的存在意义：runtime 只认 `Raster`（contract 里的最小面），所以"怎么画到像素上"
// 只有这里一处。换 canvas / 换 skia / 换离屏渲染，都只改这一个文件。
import type { Raster } from '../../../contract/types.ts';

export function contextRaster(ctx: CanvasRenderingContext2D): Raster {
  return {
    save: () => ctx.save(),
    restore: () => ctx.restore(),
    translate: (dx, dy) => ctx.translate(dx, dy),
    rotate: (radians) => ctx.rotate(radians),
    scale: (factor) => ctx.scale(factor, factor),
    alpha: (value) => {
      ctx.globalAlpha = value;
    },
    rect: (x, y, w, h, color, radius) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      // roundRect 在旧内核里没有，退回直角——形状会差一点，但不会画不出来。
      if (radius !== undefined && radius > 0 && typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, radius);
      } else {
        ctx.rect(x, y, w, h);
      }
      ctx.fill();
    },
    path: (d, paint) => {
      const path = new Path2D(d);
      if (paint.fill !== undefined) {
        ctx.fillStyle = paint.fill;
        ctx.fill(path);
      }
      if (paint.stroke !== undefined) {
        ctx.strokeStyle = paint.stroke;
        ctx.lineWidth = paint.lineWidth ?? 1;
        ctx.stroke(path);
      }
    },
    text: (text, x, y, opts) => {
      ctx.font = opts.font;
      ctx.fillStyle = opts.color;
      ctx.textAlign = opts.align;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
    },
  };
}
