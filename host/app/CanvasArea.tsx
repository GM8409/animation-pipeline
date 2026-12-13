// B3b / B6a / B6b · 剪辑页画布：挂一次孤岛，之后播放/命中都不经过 React 的渲染
//
// 三条纪律破了任何一条，`__perf.renders === 0` 就再也测不出来：
//   1. 播放时**不写 store**（`t` 写进去 = 每个订阅者都重渲染）；
//   2. 命中用 `island.t()` 而不是 store 里的 `t`（播放中两者不同）；
//   3. 画布内部分辨率固定为工程输出尺寸，坞开合只改 CSS 显示尺寸。
//
// 2026-12-13：剪辑页不再画骨、不再拖骨、不再按骨架态收窄可见面。画布只做
// “素材实例的选中框 + 拖实例 + 框选 + 缩放/平移”。
import { useEffect, useRef } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { createClock } from '../components/clock/clock.ts';
import { perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore, timelineStore } from './state.ts';
import { createIsland } from './canvas/island.ts';
import type { Island, RenderOpts } from './canvas/island.ts';
import { toCanvasPoint } from './canvas/interact.ts';
import type { Pt } from './canvas/interact.ts';
import type { DragState } from './canvas/drag.ts';
import { dragPx, isDrag } from './canvas/drag.ts';
import { drawOverlay } from './canvas/overlay.ts';
import { createPointer } from './canvas/pointer.ts';
import type { Viewport } from './canvas/view.ts';
import { IDENTITY, fitTo, zoomAt } from './canvas/view.ts';
import { useMoveInstance } from './hooks/useMoveInstance.ts';

export function CanvasArea({ stage }: { readonly stage: Stage }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const islandRef = useRef<Island | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const bandStartRef = useRef<Pt | null>(null);
  const bandRef = useRef<Box | null>(null);
  // 视图只活在会话里（不落盘、不进货 frame）：缩放/平移是"人怎么看"，不是"片子怎么拍"。
  const viewRef = useRef<Viewport>(IDENTITY);
  const panRef = useRef<Pt | null>(null);
  // 监听器只挂一次；回调每次渲染都会变，所以从 ref 里读。
  const downRef = useRef<(event: PointerEvent) => void>(() => {});
  const moveRef = useRef<(event: PointerEvent) => void>(() => {});
  const upRef = useRef<(event: PointerEvent) => void>(() => {});
  const moves = useMoveInstance();
  const commitMoveRef = useRef(moves.move);
  commitMoveRef.current = moves.move;
  const t = useSnap(timelineStore, (state) => state.t);
  const playing = useSnap(timelineStore, (state) => state.playing);
  const selection = useSnap(timelineStore, (state) => state.selection);
  const total = useSnap(sceneStore, (state) =>
    state.scene === null ? 0 : state.scene.clips.reduce((sum, clip) => sum + clip.duration, 0),
  );

  /**
   * 静止态要的那一层"编辑器 chrome"：选中框 + 框选带。
   * 直接读 store 而不是读 props：指针回调只在挂载时绑一次，闭包里的 props 会旧。
   */
  const chrome = (wanted?: number): RenderOpts => {
    const island = islandRef.current;
    const now = timelineStore.get();
    // `at` 一定要用"这次要画的那个 t"：`island.render(t, chrome())` 里 `chrome()` 先求值，
    // 此时 `island.t()` 还是上一帧的（B8d3 手测撞出来的）——画面画在旧 t、命中按新 t。
    const at = wanted ?? island?.t() ?? 0;
    const drag = dragRef.current;
    const shift = drag !== null && isDrag(drag) ? dragPx(drag) : null;
    return {
      view: viewRef.current,
      overlay: (raster, painted) => {
        drawOverlay(raster, stage, now.selection.shapes, painted, bandRef.current, shift, viewRef.current);
      },
    };
  };

  // 指针三段在 `canvas/pointer.ts`：依赖全是 ref + store + 一个命令函数。
  const pointer = createPointer({
    island: () => islandRef.current,
    stage,
    chrome,
    view: viewRef,
    pan: panRef,
    drag: dragRef,
    bandStart: bandStartRef,
    band: bandRef,
    commitMove: (clipId, ids, delta) => commitMoveRef.current(clipId, ids, delta),
  });
  downRef.current = pointer.down;
  moveRef.current = pointer.move;
  upRef.current = pointer.up;

  /** 滚轮：以指针为锚缩放（不做锚点的话，滚一下画面就往左上飞）。 */
  const wheelRef = useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = (event) => {
    const island = islandRef.current;
    if (island === null) return;
    event.preventDefault();
    const point = toCanvasPoint(island.canvas, event);
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    viewRef.current = zoomAt(viewRef.current, factor, point.x, point.y);
    island.render(island.t(), chrome());
  };

  /** 双击 = 适配窗口（把整块输出塞回画布，留 16px 边）。 */
  const fitRef = useRef<() => void>(() => {});
  fitRef.current = () => {
    const island = islandRef.current;
    if (island === null) return;
    viewRef.current = fitTo(island.canvas.width, island.canvas.height, stage.project.output.w, stage.project.output.h);
    island.render(island.t(), chrome());
  };

  // 挂孤岛：只随 stage 换（换工程 = 换素材，画布必须重建）。
  // 指针三件事在这里一并挂上——不能在子组件的 effect 里挂：React 的子 effect 先于父执行，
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
    // 首帧的 t 必须取孤岛自己的 t（就是 `?t=` 那个）：写死 0 会让"跳转后静止"的画布
    // 停在入场 0 帧——t=0 正是 appear 的 alpha=0，看起来就是一块全黑（B8d3 撞过一次）。
    const t0 = timelineStore.get().t;
    island.render(t0, chrome(t0));

    const down = (event: PointerEvent): void => downRef.current(event);
    const move = (event: PointerEvent): void => moveRef.current(event);
    const up = (event: PointerEvent): void => upRef.current(event);
    const wheel = (event: WheelEvent): void => wheelRef.current(event);
    const double = (): void => fitRef.current();
    island.canvas.addEventListener('pointerdown', down);
    island.canvas.addEventListener('pointermove', move);
    island.canvas.addEventListener('pointerup', up);
    // `passive: false`：要 preventDefault 拦住页面滚动，否则滚轮滚的是整个壳。
    island.canvas.addEventListener('wheel', wheel, { passive: false });
    island.canvas.addEventListener('dblclick', double);
    return () => {
      island.canvas.removeEventListener('pointerdown', down);
      island.canvas.removeEventListener('pointermove', move);
      island.canvas.removeEventListener('pointerup', up);
      island.canvas.removeEventListener('wheel', wheel);
      island.canvas.removeEventListener('dblclick', double);
      island.destroy();
      islandRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 读的是最新 store，不参与依赖
  }, [stage]);

  // 静止态：`t` / 选中变了才画一帧（seek、暂停回写、点选都走这里）。
  useEffect(() => {
    islandRef.current?.render(t, timelineStore.get().playing ? {} : chrome(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 是函数，语义等价于 selection/stage
  }, [t, stage, selection]);

  // 播放：时钟只管画布；`t` 不回写 store（A7 第 1 条），暂停时才回写。
  // 播放中不叠编辑器 chrome：此刻看的是片子，不是选中框。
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
