// B1c · 只有一张画布的宿主组件（A7：唯一合法入口）
//
// "只渲染一次"指的是**画布元素只建一次**：React 重渲染不会换掉这张 canvas，
// 也不会把帧数交给 React 的状态。每一帧都是命令式地画，React 只负责挂载。
//
// 组件不知道 `Raster` 之外的东西：它把 2D context 包成 `Raster` 交出去，
// 于是 runtime 的绘制代码里找不到 `document` / `canvas` 这些字。
//
// 高分屏适配：canvas 的后备缓冲按 `devicePixelRatio` 放大（width × dpr），再用
// `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` 把逻辑坐标保持成 CSS 像素——`Raster` 的
// 调用方（ClipStage / runtime）照旧只按 CSS 像素算，像素密度交给这里。
import { useEffect, useRef, useState } from 'react';
import type { Raster } from '../../../contract/types.ts';
import { contextRaster } from './raster2d.ts';
import type { TextureResolver } from './raster2d.ts';

export interface CanvasHostProps {
  readonly width: number;
  readonly height: number;
  /** 画一帧。拿到的是 contract 的 `Raster`，不是 2d context。 */
  readonly paint: (raster: Raster) => void;
  /** 变一次画一次：同一 token 重复 render 不会重画（避免同一个 t 被画两遍）。 */
  readonly paintToken?: number;
  /** 可选纹理解析器：给了才提供 Raster.texturedMesh（静息位图纹理 / 蒙皮手绘）。 */
  readonly resolveTexture?: TextureResolver;
}

function readDpr(): number {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
  return Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
}

export function CanvasHost({ width, height, paint, paintToken, resolveTexture }: CanvasHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // paint 每次 render 都是新函数；用 ref 转一手，免得它进了依赖数组、每帧都重挂。
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const [dpr, setDpr] = useState(readDpr);

  // 浏览器缩放 / 换到另一块屏：dpr 变了要重建后备缓冲，否则又糊回去。
  useEffect(() => {
    const update = (): void => setDpr(readDpr());
    window.addEventListener('resize', update);
    const media = typeof window.matchMedia === 'function' ? window.matchMedia(`(resolution: ${dpr}dppx)`) : null;
    media?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      media?.removeEventListener?.('change', update);
    };
  }, [dpr]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const bw = Math.max(1, Math.round(width * dpr));
    const bh = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('拿不到 2d context：画布尺寸或环境不对');
    // 逻辑坐标 = CSS 像素；后备缓冲乘了 dpr，每次重画前把变换归位到 dpr。
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintRef.current(contextRaster(ctx, dpr, resolveTexture));
  }, [width, height, paintToken, dpr, resolveTexture]);

  return <canvas ref={canvasRef} />;
}