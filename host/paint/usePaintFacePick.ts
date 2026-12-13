import { useEffect, useState } from 'react';

/**
 * 对象态拆面拾取（M1-09 · E11，draw 的 `startFacePick` / `cancelFacePick` / `confirmFacePick`）。
 *
 * 只存"在等用户点哪块实例上的哪个面"这一件事：进拾取 = 记块 id，画布只认这块上的面，
 * Esc / 离开对象态就收掉；真正拆面在宿主（`actions.onSplitFace`），这里不碰几何。
 */
export function usePaintFacePick(enabled: boolean): {
  readonly facePick: string | null;
  readonly start: (part: string) => void;
  readonly stop: () => void;
} {
  const [facePick, setFacePick] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) setFacePick(null);
  }, [enabled]);
  useEffect(() => {
    if (facePick === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setFacePick(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [facePick]);
  return {
    facePick,
    start: (part) => setFacePick((prev) => (prev === part ? null : part)),
    stop: () => setFacePick(null),
  };
}
