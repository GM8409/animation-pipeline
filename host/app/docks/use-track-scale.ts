// 时间轴刻度的自适应：坞多宽，一秒就多长。
//
// 原先钉死 120px/s，3 秒的段只占 360px，坞里大半空着，拖半秒要跟 60px 的格子较劲。
// 现在按坞实测宽度算，夹在 60–240px/s：太窄拼不出手感，太宽一屏看不见整段。
// 显式传 `pxPerSec` 的调用方（单测、截图脚本要稳定像素）不用这个值，交给调用方决定。
import { useEffect, useRef, useState } from 'react';

/** 给坞的宿主元素挂 ref，返回算出来的 px/s（还没量到就是 null，调用方退 120）。 */
export function useTrackScale<T extends HTMLElement>(duration: number): {
  readonly boxRef: React.RefObject<T | null>;
  readonly fitPx: number | null;
} {
  const boxRef = useRef<T | null>(null);
  const [fitPx, setFitPx] = useState<number | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (box === null || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      const width = box.clientWidth - 16; // 左右各留 8px，末刻度不贴边
      if (width <= 0 || duration <= 0) return;
      setFitPx(Math.min(240, Math.max(60, width / duration)));
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [duration]);

  return { boxRef, fitPx };
}
