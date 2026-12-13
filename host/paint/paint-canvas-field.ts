// 引力场（M2-04）：抄 draw `edit.js:applyField` —— 拖过的地方，半径内的点按
// `t = 1 - dist/R`、`w = t²(3-2t)` 跟手走。只改当前几何实例的点，不碰权重 / 骨 / 绑定。
import { useRef } from 'react';
import type { Fit } from './paint-geom.ts';
import { partHandlesOf } from './paint-geom.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';

type Points = readonly (readonly [number, number])[];
interface Pt {
  readonly x: number;
  readonly y: number;
}

export interface FieldDrag {
  /** 拖动开始时的点集（原型局部），每帧从它重算，避免误差累积。 */
  readonly points: Points;
  readonly last: Pt;
}

/** 画布像素半径：draw 的 `fieldR * scale` 同一支（百分比 × 画布短边）。 */
export function fieldRadiusPx(percent: number, width: number, height: number): number {
  return Math.max(4, (percent / 100) * Math.min(width, height));
}

/** 指针 → 画布像素（引力场按 draw 在屏幕像素里量距离，不吃素材局部坐标）。 */
export function pixelOf(el: HTMLCanvasElement | null, event: { readonly clientX: number; readonly clientY: number }): Pt | null {
  if (el === null) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return { x: ((event.clientX - rect.left) * el.width) / rect.width, y: ((event.clientY - rect.top) * el.height) / rect.height };
}

/** 一帧：`next` 是当前指针（画布像素），`prev` 是上一帧，位移换回局部坐标系加权的。 */
export function fieldStep(drag: FieldDrag, next: Pt, radiusPx: number, fit: Fit, points: Points): Points {
  const dx = (next.x - drag.last.x) / fit.scale;
  const dy = (next.y - drag.last.y) / fit.scale;
  if (dx === 0 && dy === 0) return points;
  return points.map(([x, y]) => {
    const sx = fit.ox + x * fit.scale;
    const sy = fit.oy + y * fit.scale;
    const dist = Math.hypot(sx - next.x, sy - next.y);
    if (dist > radiusPx) return [x, y] as const;
    const t = 1 - dist / radiusPx;
    const w = t * t * (3 - 2 * t);
    return [x + dx * w, y + dy * w] as const;
  });
}

/**
 * 画布上的引力场拖动：按下取当前点集，移动只改预览点，抬手交一次 `onCommit`
 * （与拖点同一条"拖动只改浮层、松手才落盘"的口径）。
 */
export function usePaintFieldDrag(deps: {
  readonly proto: CanvasProto;
  readonly part: string | null;
  readonly on: boolean;
  readonly radius: number;
  readonly canvas: () => { readonly width: number; readonly height: number } | null;
  readonly fit: () => Fit | null;
  readonly onCommit: (part: string, points: Points) => void;
}): {
  readonly begin: (point: Pt) => boolean;
  readonly move: (point: Pt | null) => Points | null;
  readonly end: () => Points | null;
} {
  const state = useRef<{ drag: FieldDrag; points: Points } | null>(null);
  return {
    begin: (point) => {
      if (!deps.on || deps.part === null) return false;
      const handles = partHandlesOf(deps.proto, deps.part);
      if (handles?.points == null) return false;      const points = handles.points.map((item) => [item.x, item.y] as const);
      state.current = { drag: { points, last: point }, points };
      return true;
    },
    move: (point) => {
      const now = state.current;
      const fit = deps.fit();
      const size = deps.canvas();
      if (now === null || point === null || fit === null || size === null) return now?.points ?? null;
      const rpx = fieldRadiusPx(deps.radius, size.width, size.height);
      const points = fieldStep(now.drag, point, rpx, fit, now.points);
      state.current = { drag: { ...now.drag, last: point }, points };
      return points;
    },
    end: () => {
      const now = state.current;
      state.current = null;
      if (now === null || deps.part === null) return null;
      deps.onCommit(deps.part, now.points);
      return now.points;
    },
  };
}
