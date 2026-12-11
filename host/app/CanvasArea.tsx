// B3b · 画布区：挂一次孤岛，之后播放/命中都不经过 React 的渲染
//
// 这一块是 A7 的现场。三条纪律破了任何一条，`__perf.renders === 0` 就再也测不出来：
//   1. 播放时**不写 store**（`t` 写进去 = 每个订阅者都重渲染）；
//   2. 命中用 `island.t()` 而不是 store 里的 `t`（播放中两者不同）；
//   3. 画布内部分辨率固定为工程输出尺寸，坞开合只改 CSS 显示尺寸。
//      第 3 条顺带把风险 2 解决了一半：不需要在坞收起时重设画布像素，也就不会"画布跟着坞重画"。
import { useEffect, useRef } from 'react';
import type { Stage } from '../../runtime/render.ts';
import { createClock } from '../components/clock/clock.ts';
import { perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore, timelineStore } from './state.ts';
import { dispatchSession } from './commands.ts';
import { createIsland } from './canvas/island.ts';
import type { Island } from './canvas/island.ts';
import { pickAt, toCanvasPoint } from './canvas/interact.ts';

export function CanvasArea({ stage }: { stage: Stage }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const islandRef = useRef<Island | null>(null);
  // 命中回调每次渲染都是新函数；监听器只挂一次，所以从 ref 里读。
  const pickRef = useRef<(event: PointerEvent) => void>(() => {});
  const t = useSnap(timelineStore, (state) => state.t);
  const playing = useSnap(timelineStore, (state) => state.playing);
  const total = useSnap(sceneStore, (state) =>
    state.scene === null ? 0 : state.scene.clips.reduce((sum, clip) => sum + clip.duration, 0),
  );

  pickRef.current = (event) => {
    const island = islandRef.current;
    if (island === null) return;
    const point = toCanvasPoint(island.canvas, event);
    dispatchSession({ k: 'select', id: pickAt(stage, island.t(), point) });
  };

  // 挂孤岛：只随 stage 换（换工程 = 换素材，画布必须重建）。
  // `pointerdown` 在这里一并挂上——不能在子组件的 effect 里挂：React 的子 effect 先于父执行，
  // 那时 island 还没建出来（第一版就是这么写的，点了没反应）。
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const island = createIsland({
      container: host,
      width: stage.project.output.w,
      height: stage.project.output.h,
      stage,
    });
    islandRef.current = island;
    perf().mounts += 1;
    island.render(0);

    const handler = (event: PointerEvent): void => pickRef.current(event);
    island.canvas.addEventListener('pointerdown', handler);
    return () => {
      island.canvas.removeEventListener('pointerdown', handler);
      island.destroy();
      islandRef.current = null;
    };
  }, [stage]);

  // 静止态：`t` 变了才画一帧（seek、暂停回写都走这里）。
  useEffect(() => {
    islandRef.current?.render(t);
  }, [t, stage]);

  // 播放：时钟只管画布；`t` 不回写 store（A7 第 1 条），暂停时才回写。
  useEffect(() => {
    if (!playing || total <= 0) return;
    const island = islandRef.current;
    if (island === null) return;
    let lastT = 0;
    const clock = createClock({
      duration: total,
      onFrame: (frameT) => {
        lastT = frameT;
        island.render(frameT);
      },
    });
    clock.start();
    return () => {
      clock.stop();
      // 暂停时把播放头交回 store：不打时间轴的桩，但"再按播放从哪开始"必须说得清。
      if (lastT > 0) timelineStore.set((prev) => ({ ...prev, t: lastT }));
    };
  }, [playing, total, stage]);

  return (
    <div
      ref={hostRef}
      data-testid="canvas-area"
      style={{ flex: 1, minWidth: 0, overflow: 'hidden', background: '#0b0b0f' }}
    />
  );
}
