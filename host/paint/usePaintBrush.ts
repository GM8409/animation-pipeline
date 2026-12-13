import { useMemo, useState } from 'react';
import type { Part } from '../../contract/schema/fig.ts';
import { makeStrokePart } from '../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../runtime/interpreters/fig-strokes.ts';

/**
 * 手绘会话（M2-01，draw 的 `state.paintSession`）：笔迹先攒在内存里，点「完成」才写盘。
 *
 * - 会话里的点是**原型局部坐标**（画布 `localOf` 直接给这一套），完成时才换算到部件局部；
 * - 预览块由本批笔迹现算（`makeStrokePart`），交给画布只画不命中，因此不需要第二条绘制链。
 */
export function usePaintBrush(): {
  readonly on: boolean;
  readonly color: string;
  readonly width: number;
  readonly alpha: number;
  readonly strokes: readonly Stroke[];
  readonly preview: Part | null;
  readonly toggle: () => void;
  readonly setColor: (next: string) => void;
  readonly setWidth: (next: number) => void;
  readonly setAlpha: (next: number) => void;
  readonly start: (point: readonly [number, number]) => void;
  readonly move: (points: readonly (readonly [number, number])[]) => void;
  readonly end: (points: readonly (readonly [number, number])[]) => void;
  readonly clear: () => void;
  readonly reset: () => void;
} {
  const [on, setOn] = useState(false);
  const [color, setColor] = useState('#e4572e');
  const [width, setWidth] = useState(4);
  const [alpha, setAlpha] = useState(1);
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [draft, setDraft] = useState<readonly (readonly [number, number])[] | null>(null);
  const paint = (points: readonly (readonly [number, number])[]): Stroke => ({
    color,
    width,
    points: points.map(([x, y]) => [x, y] as [number, number]),
    ...(alpha === 1 ? {} : { alpha }),
  });
  const preview = useMemo(() => {
    const all = [...strokes, ...(draft !== null && draft.length >= 2 ? [paint(draft)] : [])];
    return all.length === 0 ? null : makeStrokePart('__brush__', all);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- paint 只依赖这三个值
  }, [strokes, draft, color, width, alpha]);
  return {
    on,
    color,
    width,
    alpha,
    strokes,
    preview,
    toggle: () => { setOn((prev) => !prev); setDraft(null); },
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
    clear: () => { setStrokes([]); setDraft(null); },
    reset: () => { setStrokes([]); setDraft(null); setOn(false); },
  };
}
