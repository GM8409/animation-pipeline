// 空格 = 临时平移（draw 的空白左键留给框选，所以平移挪到中键 / 空格）。
//
// 单独成文件只为压 `PaintCanvas.tsx` 的 400 行硬线；没有别的语义。
import { useEffect, useRef, useState } from 'react';

export interface SpacePanHandle {
  readonly spaceRef: { readonly current: boolean };
  readonly space: boolean;
}

export function useSpacePan(): SpacePanHandle {
  const spaceRef = useRef(false);
  const [space, setSpace] = useState(false);
  useEffect(() => {
    const down = (raw: Event): void => {
      const event = raw as KeyboardEvent;
      if (event.code !== 'Space' || event.repeat) return;
      const tag = (event.target as HTMLElement | null)?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      event.preventDefault();
      spaceRef.current = true;
      setSpace(true);
    };
    const up = (raw: Event): void => {
      if ((raw as KeyboardEvent).code !== 'Space') return;
      spaceRef.current = false;
      setSpace(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', up);
    };
  }, []);
  return { spaceRef, space };
}
