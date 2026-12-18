import { useMemo, useRef, useState } from 'react';
import type { Part } from '../../../contract/fig-types.ts';
import { makeStrokePart, paintedStrokes } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import { strokeNear } from '../../../runtime/interpreters/fig-stroke-cut.ts';

export type EraseMode = 'off' | 'whole' | 'fine';

/** 与 draw 的 `#brushWidth` 同一段：值以窗口高度为基准，落笔时再除以视图缩放换成素材单位。 */
export const BRUSH_WIDTH_MIN = 0.002;
export const BRUSH_WIDTH_MAX = 0.08;
export const BRUSH_WIDTH_STEP = 0.002;
export const BRUSH_WIDTH_DEFAULT = 0.012;

const viewHeightPx = (): number =>
  typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720;

/** 窗口比例粗细 → 当前画布缩放下写到 stroke.width 的素材单位。 */
export function brushWorldWidthOf(rawWidth: number, scale: number): number {
  return Math.max(1e-4, (rawWidth * viewHeightPx()) / Math.max(scale, 1e-6));
}

/** 橡皮半径（屏幕 CSS px）：同 draw `drawBrushGhost` / `eraseAt` 的 `max(5, 粗细px * 0.8 + 4)`。 */
export function eraserScreenRadiusOf(rawWidth: number): number {
  return Math.max(5, rawWidth * viewHeightPx() * 0.8 + 4);
}

/** 橡皮半径（素材单位）：光标圈按屏幕 px 画，落点换算成当前缩放下的世界半径。 */
export function eraserWorldRadiusOf(rawWidth: number, scale: number): number {
  return eraserScreenRadiusOf(rawWidth) / Math.max(scale, 1e-6);
}

/**
 * 手绘会话（M2-01/03，draw 的 `state.paintSession`）：笔迹先攒在内存里，点「完成」或离开手绘才写盘。
 *
 * - 会话里的点是**原型局部坐标**（画布 `localOf` 直接给这一套），完成时才换算到部件局部；
 * - 粗细按窗口高度归一（draw 口径），避免换素材 / 缩放后同一档粗细变成巨笔；
 * - 预览块由本批笔迹现算（`makeStrokePart`），交给画布只画不命中，因此不需要第二条绘制链；
 * - 橡皮两档（M2-03）：整笔删 / 精细切口；对象态/编辑态由 session 决定改会话还是落盘。
 */
export function usePaintBrush(scaleRef?: { readonly current: number }): {
  readonly on: boolean;
  readonly eraser: EraseMode;
  readonly color: string;
  readonly width: number;
  readonly alpha: number;
  readonly strokes: readonly Stroke[];
  readonly preview: Part | null;
  readonly toggle: () => void;
  readonly setEraser: (next: EraseMode) => void;
  readonly setColor: (next: string) => void;
  readonly setWidth: (next: number) => void;
  readonly setAlpha: (next: number) => void;
  readonly start: (point: readonly [number, number]) => void;
  readonly move: (points: readonly (readonly [number, number])[]) => void;
  readonly end: (points: readonly (readonly [number, number])[]) => void;
  readonly erase: (point: readonly [number, number], done?: boolean) => boolean;
  readonly clear: () => void;
  readonly reset: () => void;
} {
  const [on, setOn] = useState(false);
  const [eraser, setEraser] = useState<EraseMode>('off');
  const [color, setColor] = useState('#5b93c9');
  const [width, setWidthRaw] = useState(BRUSH_WIDTH_DEFAULT);
  const [alpha, setAlpha] = useState(0.9);
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [draft, setDraft] = useState<readonly (readonly [number, number])[] | null>(null);
  const cutRef = useRef<Stroke | null>(null);
  const setWidth = (next: number): void => {
    if (!Number.isFinite(next)) return;
    setWidthRaw(Math.min(BRUSH_WIDTH_MAX, Math.max(BRUSH_WIDTH_MIN, next)));
  };
  const paint = (points: readonly (readonly [number, number])[]): Stroke => ({
    color,
    width: brushWorldWidthOf(width, scaleRef?.current ?? 1),
    points: points.map(([x, y]) => [x, y] as [number, number]),
    ...(alpha === 1 ? {} : { alpha }),
  });
  const preview = useMemo(() => {
    const all = [...strokes, ...(draft !== null && draft.length >= 2 ? [paint(draft)] : [])];
    return all.length === 0 ? null : makeStrokePart('__brush__', all);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- paint 依赖 color/width/alpha 与当前缩放
  }, [strokes, draft, color, width, alpha]);
  return {
    on,
    eraser,
    color,
    width,
    alpha,
    strokes,
    preview,
    toggle: () => { cutRef.current = null; setOn((prev) => !prev); setEraser('off'); setDraft(null); },
    setEraser: (next) => { cutRef.current = null; setEraser(next); setOn(false); setDraft(null); },
    setColor,
    setWidth,
    setAlpha,
    start: (point) => setDraft([point]),
    move: (points) => setDraft(points),
    end: (points) => {
      setDraft(null);
      if (points.length < 2) return;
      setStrokes((prev) => [...prev, paint(points)]);
    },
    erase: (point, done = false) => {
      if (eraser === 'off') return false;
      const scale = Math.max(scaleRef?.current ?? 1, 1e-6);
      const radius = eraserWorldRadiusOf(width, scale);
      const painted = paintedStrokes(strokes);
      if (eraser === 'whole') {
        cutRef.current = null;
        if (painted.length === 0) return false;
        const kept = strokes.filter((op) => op.erase === true || !strokeNear(op, point, radius, 1.5 / scale));
        if (kept.length === strokes.length) return false;
        const rest = paintedStrokes(kept);
        setStrokes(rest.length === 0 ? [] : kept);
        return true;
      }
      const current = cutRef.current;
      if (current === null) {
        if (painted.length === 0) return false;
        if (!painted.some((op) => strokeNear(op, point, radius, 0))) return false;
        const cut: Stroke = {
          color: '#000000',
          width: radius * 2,
          erase: true,
          points: [[point[0], point[1]], [point[0], point[1]]],
        };
        cutRef.current = cut;
        setStrokes((prev) => [...prev, cut]);
        return true;
      }
      const last = current.points[current.points.length - 1]!;
      if (Math.abs(last[0] - point[0]) > 1e-6 || Math.abs(last[1] - point[1]) > 1e-6) {
        const next: Stroke = { ...current, points: [...current.points, [point[0], point[1]]] };
        cutRef.current = next;
        setStrokes((prev) => prev.map((op) => (op === current ? next : op)));
      }
      if (done) cutRef.current = null;
      return true;
    },
    clear: () => { cutRef.current = null; setStrokes([]); setDraft(null); },
    reset: () => { cutRef.current = null; setStrokes([]); setDraft(null); setOn(false); setEraser('off'); },
  };
}