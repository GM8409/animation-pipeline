// M3-01 · 视角锚定到图层：把视图 fit 到给定世界盒（层包围盒）。
//
// 单独成文件只为压 `PaintCanvas.tsx` 的 400 行硬线；只做"换 key 就 fit 一次"。
import { useEffect, type RefObject } from 'react';
import type { Box } from '../../../contract/types.ts';
import { fitOf } from './paint-geom.ts';
import type { Viewport } from '../../app/canvas/view.ts';

export function useCanvasFocus(
  ref: RefObject<HTMLCanvasElement | null>,
  viewRef: { current: Viewport | null },
  focus: { readonly box: Box; readonly key: number } | null,
  repaint: () => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (focus === null || el === null) return;
    viewRef.current = fitOf(focus.box, el.width, el.height);
    repaint();
  }, [focus?.key]);
}
