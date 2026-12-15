// ⑨ 对象态 ↔ 编辑态切换时 fit 一次：进出编辑把视图打回「适配素材」，
// 编辑态内部换选中件 / 换点子态不重 fit（只看 edit 布尔的跳变，不看选中项）。
import { useEffect, useRef } from 'react';
import type { Viewport } from '../../viewport.ts';

export function useCanvasFitOnModeSwitch(
  viewRef: { current: Viewport | null },
  edit: boolean,
  repaint: () => void,
): void {
  const prev = useRef<boolean | null>(null);
  useEffect(() => {
    if (prev.current !== null && prev.current !== edit) {
      // null = 下一帧用 fitRef 的适配视图（usePaintScene 的 `viewRef.current ?? fit`）。
      viewRef.current = null;
      repaint();
    }
    prev.current = edit;
  }, [edit, viewRef, repaint]);
}
