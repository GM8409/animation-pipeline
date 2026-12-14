// 播放：时钟只管画布；`t` 不回写 store（A7 第 1 条），暂停时才回写。
// 播放中不叠编辑器 chrome：此刻看的是片子，不是选中框。
//
// 2026-12-15 夜两处手感（手测必然碰到的）：
//   1. **从播放头开始播**：在 2.0s 处按播放却从头放，会被当成 bug（`from`）；
//   2. **放到末尾停住**：原先时钟默认循环，按一次"播放"永远停不下来；现在到末尾
//      自动回"暂停态"，播放头留在末尾，再按播放则从 0 重放。
import { useEffect } from 'react';
import type { Stage } from '../../../runtime/render.ts';
import { createClock } from '../../components/clock/clock.ts';
import { dispatchSession } from '../commands.ts';
import { timelineStore } from '../state.ts';
import { publishLiveT } from '../live-t.ts';
import type { Island } from '../canvas/island.ts';

/** 末尾容差：时钟给的是浮点秒，`frameT === total` 几乎不会精确成立。 */
const END_EPS = 1e-6;

export function useCanvasClock(island: { current: Island | null }, playing: boolean, total: number, stage: Stage): void {
  useEffect(() => {
    if (!playing || total <= 0) return;
    const current = island.current;
    if (current === null) return;
    // 拖着播放头按播放 = 从那儿开始；停在末尾再按 = 从 0 重放。
    const head = timelineStore.get().t;
    const from = head >= total - END_EPS ? 0 : head;
    let lastT = from;
    const clock = createClock({
      duration: total,
      from,
      loop: false,
      onFrame: (frameT) => {
        lastT = frameT;
        publishLiveT(frameT);
        current.render(frameT);
        // 到头了：把按钮的语义交回"播放"，否则它会一直显示"暂停"而片子已经不动。
        if (frameT >= total - END_EPS) dispatchSession({ k: 'pause' });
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
