// 摄像页的播放时钟（从 `CamShell` 抽出来的：`CamBody` 是 99 行冻结档，只许降不许涨）。
//
// 与剪辑页同一条纪律：**播放中不写 store**，每帧只直写世界层与那串数字；
// 暂停时把最后一帧交回 store。时钟文字走 `dom-text`，不用 `textContent`（会换掉 React 的 Text 节点）。
import { useEffect } from 'react';
import { createClock } from '../components/clock/clock.ts';
import type { WorldViewHandle } from './WorldView.tsx';
import { camStore } from './state.ts';

export interface CamClockArgs {
  readonly playing: boolean;
  readonly total: number;
  readonly stage: unknown;
  readonly view: { current: WorldViewHandle | null };
  readonly writeClock: (text: string) => void;
}

export function useCamClock({ playing, total, stage, view, writeClock }: CamClockArgs): void {
  useEffect(() => {
    if (!playing || total <= 0) return;
    let lastT = 0;
    const clock = createClock({
      duration: total,
      onFrame: (frameT) => {
        lastT = frameT;
        view.current?.draw(frameT);
        writeClock(frameT.toFixed(2));
      },
    });
    clock.start();
    return () => {
      clock.stop();
      if (lastT > 0) camStore.set((prev) => ({ ...prev, t: lastT }));
    };
    // 只在播放 / 段换时重起：`view` 与 `writeClock` 都是稳定引用（ref / useCallback）。
  }, [playing, total, stage, view, writeClock]);
}