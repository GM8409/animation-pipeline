// 播放：时钟只管画布；`t` 不回写 store（A7 第 1 条），暂停时才回写。
// 播放中不叠编辑器 chrome：此刻看的是片子，不是选中框。
import { useEffect } from 'react';
import type { Stage } from '../../../runtime/render.ts';
import { createClock } from '../../components/clock/clock.ts';
import { timelineStore } from '../state.ts';
import type { Island } from '../canvas/island.ts';

export function useCanvasClock(island: { current: Island | null }, playing: boolean, total: number, stage: Stage): void {
  useEffect(() => {
    if (!playing || total <= 0) return;
    const current = island.current;
    if (current === null) return;
    let lastT = 0;
    const clock = createClock({
      duration: total,
      onFrame: (frameT) => {
        lastT = frameT;
        current.render(frameT);
      },
    });
    clock.start();
    return () => {
      clock.stop();
      // 暂停时把播放头交回 store：不打时间轴的桩，但"再按播放从哪开始"必须说得清。
      if (lastT > 0) timelineStore.set((prev) => ({ ...prev, t: lastT }));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- island 是 ref，身份稳定；stage 换了要重起时钟
  }, [playing, total, stage, island]);
}
