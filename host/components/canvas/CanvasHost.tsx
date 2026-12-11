// B1c · 只有一张画布的宿主组件（A7：唯一合法入口）
//
// "只渲染一次"指的是**画布元素只建一次**：React 重渲染不会换掉这张 canvas，
// 也不会把帧数交给 React 的状态。每一帧都是命令式地画，React 只负责挂载。
//
// 组件不知道 `Raster` 之外的东西：它把 2D context 包成 `Raster` 交出去，
// 于是 runtime 的绘制代码里找不到 `document` / `canvas` 这些字。
import { useEffect, useRef } from 'react';
import type { Raster } from '../../../contract/types.ts';
import { contextRaster } from './raster2d.ts';

export interface CanvasHostProps {
  readonly width: number;
  readonly height: number;
  /** 画一帧。拿到的是 contract 的 `Raster`，不是 2d context。 */
  readonly paint: (raster: Raster) => void;
  /** 变一次画一次：同一 token 重复 render 不会重画（避免同一个 t 被画两遍）。 */
  readonly paintToken?: number;
}

export function CanvasHost({ width, height, paint, paintToken }: CanvasHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // paint 每次 render 都是新函数；用 ref 转一手，免得它进了依赖数组、每帧都重挂。
  const paintRef = useRef(paint);
  paintRef.current = paint;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('拿不到 2d context：画布尺寸或环境不对');
    paintRef.current(contextRaster(ctx));
  }, [width, height, paintToken]);

  return <canvas ref={canvasRef} />;
}
