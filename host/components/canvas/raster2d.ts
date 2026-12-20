// B1c · `Raster` → 浏览器的 2D context 适配器（host 层唯一知道 canvas 的地方）
//
// 这一层的存在意义：runtime 只认 `Raster`（contract 里的最小面），所以"怎么画到像素上"
// 只有这里一处。换 canvas / 换 skia / 换离屏渲染，都只改这一个文件。
import type { Raster, TexturePaintSpec } from '../../../contract/types.ts';
import { paintTexturedMesh } from './texture-mesh.ts';
import type { TextureResolver } from './texture-mesh.ts';
export type { TextureResolver } from './texture-mesh.ts';

// 隔离层临时画布按嵌套深度池化：同一帧里 A 件 isolate 尚未合回时又画 B 件（或将来分组再套 isolate），
// 各层拿到自己的 canvas，不会互相清掉内容。深度用完归还，正常渲染只复用固定几张。
const scratchPool: HTMLCanvasElement[] = [];
let scratchDepth = 0;

function acquireScratch(width: number, height: number): { readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) return null;
  const canvas = scratchPool[scratchDepth] ?? (scratchPool[scratchDepth] = document.createElement('canvas'));
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  scratchDepth += 1;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return { canvas, ctx };
}

function releaseScratch(): void {
  scratchDepth = Math.max(0, scratchDepth - 1);
}

/**
 * 屏幕 CSS 像素 → 当前用户单位。
 * `cssScale` 是画布基础变换（CSS px → 后备像素）的缩放，例如 dpr；当前变换已经叠了
 * 世界/相机缩放，所以 px 线宽要乘 `cssScale` 再除以当前总缩放，最终落到屏幕仍是恒定 CSS px。
 */
function pxLineWidth(ctx: CanvasRenderingContext2D, px: number, cssScale: number): number {
  const m = ctx.getTransform();
  const scale = Math.hypot(m.a, m.b);
  const width = Math.max(0.6, px);
  return scale > 0 ? (width * cssScale) / scale : width;
}

/** `lineWidthPx` 优先；否则退回当前坐标系单位的旧 `lineWidth`。 */
function strokeWidthOf(
  ctx: CanvasRenderingContext2D,
  paint: { readonly lineWidth?: number; readonly lineWidthPx?: number },
  cssScale: number,
  fallback: number,
  min: number,
): number {
  if (paint.lineWidthPx !== undefined) return pxLineWidth(ctx, paint.lineWidthPx, cssScale);
  return Math.max(min, paint.lineWidth ?? fallback);
}

export function contextRaster(ctx: CanvasRenderingContext2D, cssScale = 1, resolveTexture?: TextureResolver): Raster {
  return {
    save: () => ctx.save(),
    restore: () => ctx.restore(),
    translate: (dx, dy) => ctx.translate(dx, dy),
    rotate: (radians) => ctx.rotate(radians),
    scale: (factor) => ctx.scale(factor, factor),
    alpha: (value) => {
      ctx.globalAlpha = value;
    },
    isolate: (draw) => {
      const slot = acquireScratch(ctx.canvas.width, ctx.canvas.height);
      if (slot === null) throw new Error('当前环境拿不到 2D 隔离临时画布：无法渲染擦除掩码');
      const { canvas: scratch, ctx: sctx } = slot;
      try {
        const m = ctx.getTransform();
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.globalAlpha = 1;
        sctx.globalCompositeOperation = 'source-over';
        sctx.clearRect(0, 0, scratch.width, scratch.height);
        sctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
        draw(contextRaster(sctx, cssScale, resolveTexture));
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(scratch, 0, 0);
        ctx.restore();
      } finally {
        releaseScratch();
      }
    },
    cutPath: (d, lineWidth) => {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(d));
      ctx.restore();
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
    clipCircle: (cx, cy, r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2);
      ctx.clip();
    },
    clipRect: (x, y, w, h) => {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    },
    path: (d, paint) => {
      const path = new Path2D(d);
      if (paint.fill !== undefined) {
        ctx.fillStyle = paint.fill;
        ctx.fill(path);
      }
      if (paint.stroke !== undefined) {
        ctx.strokeStyle = paint.stroke;
        ctx.lineWidth = paint.lineWidthPx !== undefined
          ? pxLineWidth(ctx, paint.lineWidthPx, cssScale)
          : (paint.lineWidth ?? 1);
        // 一笔一条 path 时转角靠 join 补、笔首笔尾靠 cap 圆；与 draw 的观感一致。
        // 虚线边线（dash 给定且非空）用平口收尾，节距按当前坐标系单位走。
        const dashed = paint.dash !== undefined && paint.dash.length > 0;
        ctx.lineJoin = 'round';
        ctx.lineCap = dashed ? 'butt' : 'round';
        if (dashed) ctx.setLineDash([...paint.dash!]);
        ctx.stroke(path);
        if (dashed) ctx.setLineDash([]);
      }
    },
    mesh: (...args) => paintMesh(ctx, cssScale, ...args),
    ...(resolveTexture === undefined ? {} : {
      texturedMesh: (...args: Parameters<NonNullable<Raster['texturedMesh']>>) => {
        paintTexturedMesh(ctx, cssScale, resolveTexture, ...args);
      },
    }),
    text: (text, x, y, opts) => {
      ctx.font = opts.font;
      ctx.fillStyle = opts.color;
      ctx.textAlign = opts.align;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
    },
    measureText: (text, font) => {
      ctx.font = font;
      return ctx.measureText(text).width;
    },
  };
}

type MeshArgs = Parameters<Raster['mesh']>;

function edgeKey(a: number, b: number): string {
  return a < b ? `${a},${b}` : `${b},${a}`;
}

/** 只被一个面用到的边才是外轮廓/洞边；多面网格内部共享边不参与样式描边。 */
function boundaryEdgesOf(faces: MeshArgs[1]): { a: number; b: number }[] {
  const count = new Map<string, number>();
  const ends = new Map<string, { a: number; b: number }>();
  const bump = (a: number, b: number): void => {
    if (a === b) return;
    const key = edgeKey(a, b);
    count.set(key, (count.get(key) ?? 0) + 1);
    if (!ends.has(key)) ends.set(key, a < b ? { a, b } : { a: b, b: a });
  };
  for (const face of faces) {
    const rings = [face.loop, ...(face.holes ?? [])];
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i += 1) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        bump(a, b);
      }
    }
  }
  const out: { a: number; b: number }[] = [];
  for (const [key, n] of count) {
    if (n === 1) {
      const e = ends.get(key);
      if (e !== undefined) out.push(e);
    }
  }
  return out;
}

/** 面按 evenodd 填；样式描边只沿网格外轮廓与洞边（内部共享边不描）。没填也没描时给每条面轮廓；最后画不闭合的线。 */
function paintMesh(ctx: CanvasRenderingContext2D, cssScale: number, ...args: MeshArgs): void {
  const [points, faces, wires, paint] = args;
  const trace = (indices: readonly number[]): void => {
    const first = points[indices[0]!];
    if (first === undefined) return;
    ctx.moveTo(first[0], first[1]);
    for (let i = 1; i < indices.length; i += 1) {
      const point = points[indices[i]!];
      if (point !== undefined) ctx.lineTo(point[0], point[1]);
    }
    ctx.closePath();
  };
  if (paint.fill !== undefined) {
    // 所有面拼进一条 path 一次填充，避免逐三角抗锯齿在内部共享边露发丝缝。
    ctx.beginPath();
    for (const face of faces) {
      trace(face.loop);
      for (const hole of face.holes ?? []) trace(hole);
    }
    ctx.fillStyle = paint.fill;
    ctx.fill('evenodd');
  }
  if (paint.stroke !== undefined) {
    ctx.strokeStyle = paint.stroke;
    ctx.lineWidth = strokeWidthOf(ctx, paint, cssScale, 1, 0.6);
    // 边框按边界边邻接成环再描，保留闭合转角的连续观感；多面网格内部边不描。
    const edges = boundaryEdgesOf(faces);
    const adj = new Map<number, number[]>();
    const used = new Set<string>();
    for (const { a, b } of edges) {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a)!.push(b);
      adj.get(b)!.push(a);
    }
    for (const edge of edges) {
      const startKey = edgeKey(edge.a, edge.b);
      if (used.has(startKey)) continue;
      let prev = edge.a;
      let cur = edge.b;
      used.add(startKey);
      ctx.beginPath();
      const startPoint = points[prev];
      const firstPoint = points[cur];
      if (startPoint === undefined || firstPoint === undefined) continue;
      ctx.moveTo(startPoint[0], startPoint[1]);
      ctx.lineTo(firstPoint[0], firstPoint[1]);
      for (let guard = 0; guard < edges.length; guard += 1) {
        const neighbors = adj.get(cur) ?? [];
        let next: number | undefined;
        for (const cand of neighbors) {
          if (cand === prev) continue;
          const key = edgeKey(cur, cand);
          if (used.has(key)) continue;
          next = cand;
          used.add(key);
          break;
        }
        if (next === undefined) break;
        const np = points[next];
        if (np === undefined) break;
        ctx.lineTo(np[0], np[1]);
        prev = cur;
        cur = next;
      }
      ctx.closePath();
      ctx.stroke();
    }
  } else if (paint.fill === undefined) {
    // 没填也没描：给一条可见的轮廓，否则空面在画布上等于消失（draw 同此）。
    ctx.strokeStyle = 'rgba(150,170,200,.55)';
    ctx.lineWidth = 1;
    for (const face of faces) {
      ctx.beginPath();
      trace(face.loop);
      for (const hole of face.holes ?? []) trace(hole);
      ctx.stroke();
    }
  }
  if (wires.length === 0) return;
  ctx.strokeStyle = paint.stroke ?? 'rgba(150,170,200,.55)';
  ctx.lineWidth = paint.stroke === undefined
    ? 1
    : strokeWidthOf(ctx, paint, cssScale, 1, 0.6);
  for (const [a, b] of wires) {
    const pa = points[a];
    const pb = points[b];
    if (pa === undefined || pb === undefined) continue;
    ctx.beginPath();
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1]);
    ctx.stroke();
  }
}
