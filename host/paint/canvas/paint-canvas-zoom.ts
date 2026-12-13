// 画布的滚轮缩放 / 双击适配：挂原生监听，`passive:false` 才能拦住页面滚动。
import { useEffect, type RefObject } from 'react';
import { zoomAt } from '../../app/canvas/view.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import type { Fit } from './paint-geom.ts';

export function useCanvasZoom(
  ref: RefObject<HTMLCanvasElement | null>,
  fitRef: { current: Fit | null },
  viewRef: { current: Viewport | null },
  edit: boolean,
  repaint: () => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const wheel = (event: WheelEvent): void => {
      const fit = fitRef.current;
      if (fit === null) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = ((event.clientX - rect.left) * el.width) / rect.width;
      const py = ((event.clientY - rect.top) * el.height) / rect.height;
      viewRef.current = zoomAt(viewRef.current ?? fit, event.deltaY < 0 ? 1.1 : 1 / 1.1, px, py);
      repaint();
    };
    const double = (): void => {
      // 编辑态的双击归"边上加点"（React 的 onDoubleClick），不把视图打回适配。
      if (edit) return;
      viewRef.current = null;
      repaint();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('dblclick', double);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('dblclick', double);
    };
  }, [edit]);
}
