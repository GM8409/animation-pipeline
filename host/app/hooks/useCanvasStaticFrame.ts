// 静止态：`t` / 选中变了才画一帧（seek、暂停回写、点选都走这里）。
// 播放态不在这里——那是 `useCanvasClock` 的事，播放中不叠编辑器 chrome。
import { useEffect } from 'react';
import type { Stage } from '../../../runtime/render.ts';
import { timelineStore } from '../state.ts';
import type { Island, RenderOpts } from '../canvas/island.ts';

export function useCanvasStaticFrame(
  island: { current: Island | null },
  chrome: (wanted?: number) => RenderOpts,
  t: number,
  stage: Stage,
  selection: unknown,
): void {
  useEffect(() => {
    island.current?.render(t, timelineStore.get().playing ? {} : chrome(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 是函数，语义等价于 selection/stage
  }, [t, stage, selection]);
}
