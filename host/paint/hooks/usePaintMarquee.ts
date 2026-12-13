// 对象态空白框选（draw 的 `objbox`）：起手存局部坐标，移动只改虚线框，抬手落一次选择集。
//
// 命中口径同 draw：实例**任一角**落在框内就算选中；Shift 追加、不按 Shift 覆盖。
// 单独成文件只为压 `PaintCanvas.tsx` 的 400 行硬线。
import { useRef } from 'react';
import type { Box } from '../../../contract/types.ts';

type Point = { readonly x: number; readonly y: number };
type BoxEntry = { readonly id: string; readonly box: Box };
type Marquee = { a: Point; b: Point; add: boolean; moved: boolean };

export interface PaintMarqueeHandle {
  readonly marqueeRef: { readonly current: Marquee | null };
  /** 空白处按下：记起手点（`add` = Shift 追加）。 */
  readonly start: (point: Point, add: boolean) => void;
  /** 拖动：超过 3px 才算"真的在框"，返回是否正在框。 */
  readonly move: (point: Point, camScale: number) => boolean;
  /** 抬手：把命中整组交给选择集；返回是否处理了框选。 */
  readonly finish: () => boolean;
}

export function usePaintMarquee(
  boxesRef: { readonly current: readonly BoxEntry[] },
  onPickParts: (parts: readonly string[], additive: boolean) => void,
  repaint: () => void,
): PaintMarqueeHandle {
  const marqueeRef = useRef<Marquee | null>(null);
  const start = (point: Point, add: boolean): void => {
    marqueeRef.current = { a: point, b: point, add, moved: false };
  };
  const move = (point: Point, camScale: number): boolean => {
    const marquee = marqueeRef.current;
    if (marquee === null) return false;
    const toll = 3 / camScale;
    const moved = marquee.moved || Math.abs(point.x - marquee.a.x) > toll || Math.abs(point.y - marquee.a.y) > toll;
    marqueeRef.current = { ...marquee, b: point, moved };
    repaint();
    return true;
  };
  const finish = (): boolean => {
    const marquee = marqueeRef.current;
    if (marquee === null) return false;
    marqueeRef.current = null;
    if (marquee.moved) {
      const x0 = Math.min(marquee.a.x, marquee.b.x);
      const x1 = Math.max(marquee.a.x, marquee.b.x);
      const y0 = Math.min(marquee.a.y, marquee.b.y);
      const y1 = Math.max(marquee.a.y, marquee.b.y);
      const ids = boxesRef.current
        .filter((item) => {
          const b = item.box;
          return [
            [b.x, b.y],
            [b.x + b.w, b.y],
            [b.x, b.y + b.h],
            [b.x + b.w, b.y + b.h],
          ].some(([x, y]) => x !== undefined && y !== undefined && x >= x0 && x <= x1 && y >= y0 && y <= y1);
        })
        .map((item) => item.id);
      onPickParts(ids, marquee.add);
    }
    repaint();
    return true;
  };
  return { marqueeRef, start, move, finish };
}
