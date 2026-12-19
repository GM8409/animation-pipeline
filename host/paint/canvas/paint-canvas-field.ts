// 引力场（M2-04）：抄 draw `edit.js:applyField` —— 拖过的地方，半径内的点按
// `t = 1 - dist/R`、`w = t²(3-2t)` 跟手走。只改当前几何实例的点，不碰权重 / 骨 / 绑定。
import { useRef } from 'react';
import type { Fit, PartHandles } from './paint-geom.ts';
import { partHandlesOf } from './paint-geom.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';

type Points = readonly (readonly [number, number])[];
interface Pt {
  readonly x: number;
  readonly y: number;
}

export interface FieldDrag {
  /** 拖动开始时的点集（原型局部）；首帧兜底用，持续拖动时每帧把上一帧结果继续传进来。 */
  readonly points: Points;
  readonly last: Pt;
}

/** 画布像素半径：draw 的 `fieldR * scale` 同一支（百分比 × 画布短边）。 */
export function fieldRadiusPx(percent: number, width: number, height: number): number {
  return Math.max(4, (percent / 100) * Math.min(width, height));
}

/** 指针 → 画布 CSS px（引力场按 draw 在屏幕像素里量距离，不吃素材局部坐标）。 */
export function pixelOf(el: HTMLCanvasElement | null, event: { readonly clientX: number; readonly clientY: number }): Pt | null {
  if (el === null) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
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

/** 带自转 / 骨帧的口径：点集存原始点空间，屏幕距离按世界点量，位移逆旋转回原始空间再加权。
 *  `points` 必须是**当前帧的活点集**（上一帧 move 的结果），每帧只按本帧位移增量累积；
 *  不能每帧都拿 begin 时的快照重算，否则拖多远都只剩最后一小步（draw 的 `applyField` 就是原地累加）。
 *  恒等变换时与 `fieldStep` 完全一致；预览与提交都不用再换算。 */
export function fieldStepInHandles(
  drag: FieldDrag,
  next: Pt,
  radiusPx: number,
  fit: Fit,
  handles: PartHandles,
  points: Points,
): Points {
  const dx = (next.x - drag.last.x) / fit.scale;
  const dy = (next.y - drag.last.y) / fit.scale;
  if (dx === 0 && dy === 0) return points;
  const o = handles.toLocal({ x: 0, y: 0 });
  const q = handles.toLocal({ x: dx, y: dy });
  const rx = q.x - o.x;
  const ry = q.y - o.y;
  return points.map(([x, y]) => {
    const world = handles.toWorld({ x, y });
    const sx = fit.ox + world.x * fit.scale;
    const sy = fit.oy + world.y * fit.scale;
    const dist = Math.hypot(sx - next.x, sy - next.y);
    if (dist > radiusPx) return [x, y] as const;
    const t = 1 - dist / radiusPx;
    const w = t * t * (3 - 2 * t);
    return [x + rx * w, y + ry * w] as const;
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
      if (handles?.points == null || handles.local == null) return false;
      const points = handles.local;
      state.current = { drag: { points, last: point }, points };
      return true;
    },
    move: (point) => {
      const now = state.current;
      const fit = deps.fit();
      const size = deps.canvas();
      if (now === null || point === null || fit === null || size === null) return now?.points ?? null;
      const handles = deps.part === null ? null : partHandlesOf(deps.proto, deps.part);
      if (handles === null) return now.points;
      const rpx = fieldRadiusPx(deps.radius, size.width, size.height);
      // 用上一帧留下的活点集继续推，而不是 now.drag.points 的 begin 快照：与 draw 的 applyField 同口径。
      const points = fieldStepInHandles(now.drag, point, rpx, fit, handles, now.points);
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
