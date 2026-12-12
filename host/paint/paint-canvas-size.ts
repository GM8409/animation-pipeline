// 绘画台画布的"重画信号"：客户区变化、或顶栏点了「适配」。
//
// 不存尺寸、不存缩放：尺寸每帧从 `getBoundingClientRect` 现读（CSS 100%），
// 这个钩子只负责在布局变化时让画布重画一次。
import { useEffect, useRef, useState, type RefObject } from 'react';

export function useCanvasVersion(
  ref: RefObject<HTMLCanvasElement | null>,
  fitKey: number,
  reset: () => void,
): readonly [number, () => void] {
  const [version, setVersion] = useState(0);
  const repaint = (): void => setVersion((value) => value + 1);
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => {
    const el = ref.current;
    if (el === null || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setVersion((value) => value + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  useEffect(() => {
    if (fitKey === 0) return;
    resetRef.current();
    setVersion((value) => value + 1);
  }, [fitKey]);
  return [version, repaint];
}
