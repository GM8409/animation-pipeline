// 剪辑区播放时钟（旧剪辑页 `useCanvasClock` 的迁移）：
// `playing` 时按真实秒推进「全片时刻」，每帧经 `live-t` 旁路通知画布与时间轴播放头直接重绘 / 改 DOM；
// **不写 store**（避免每帧重渲染整棵树）。暂停 / 播到片尾才把最后一帧回写 `timelineStore.t`。
import { useEffect } from 'react';
import { createClock } from '../../components/clock/clock.ts';
import { timelineStore } from '../../app/state.ts';
import { dispatchSession } from '../../app/commands.ts';
import { publishLiveT } from '../../app/live-t.ts';
import { useSnap } from '../../store/useSnap.ts';

/** 片长（秒）：来自当前 scene 的各段之和（段长改动后会变，调用方按渲染传入）。 */
export function useClipPlayback(total: number): void {
  const playing = useSnap(timelineStore, (s) => s.playing);
  useEffect(() => {
    if (!playing || !(total > 0)) return undefined;
    const startAt = timelineStore.get().t;
    // 停在片尾再按播放：从头放（与旧剪辑页同一条手感）。
    const from = startAt >= total - 1e-3 ? 0 : startAt;
    let landed = from;
    const clock = createClock({
      duration: total,
      from,
      loop: false,
      onFrame: (t) => {
        landed = t;
        publishLiveT(t);
        if (t >= total - 1e-4) dispatchSession({ k: 'pause' });
      },
    });
    clock.start();
    return () => {
      clock.stop();
      // 暂停（或播放中段长变了）时把落点写回 store：画布与播放头的静态位置重新对上这一帧。
      timelineStore.set((prev) => (prev.t === landed ? prev : { ...prev, t: landed }));
    };
  }, [playing, total]);
}