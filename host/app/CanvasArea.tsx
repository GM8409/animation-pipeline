// B3b / B6a · 画布区：挂一次孤岛，之后播放/命中都不经过 React 的渲染
//
// 这一块是 A7 的现场。三条纪律破了任何一条，`__perf.renders === 0` 就再也测不出来：
//   1. 播放时**不写 store**（`t` 写进去 = 每个订阅者都重渲染）；
//   2. 命中用 `island.t()` 而不是 store 里的 `t`（播放中两者不同）；
//   3. 画布内部分辨率固定为工程输出尺寸，坞开合只改 CSS 显示尺寸。
//
// B6a 在这里加的是"允许人做的三个动作"（G12 新口径）：点选、Shift 加选、空白拖框选。
// 三者都只发**会话命令**，一个字节都不写文件。
import { useEffect, useRef } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { frameAt, screenBoxOf } from '../../runtime/render.ts';
import { createClock } from '../components/clock/clock.ts';
import { perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore, timelineStore } from './state.ts';
import { dispatchSession } from './commands.ts';
import { createIsland } from './canvas/island.ts';
import type { Island, RenderOpts } from './canvas/island.ts';
import { boxSelect, visibleIn } from './session.ts';
import { toCanvasPoint } from './canvas/interact.ts';
import type { Pt } from './canvas/interact.ts';
import { drawOverlay } from './canvas/overlay.ts';

const normRect = (a: Pt, b: Pt): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

export function CanvasArea({ stage }: { stage: Stage }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const islandRef = useRef<Island | null>(null);
  const dragRef = useRef<Pt | null>(null);
  const bandRef = useRef<Box | null>(null);
  // 监听器只挂一次；回调每次渲染都会变，所以从 ref 里读。
  const downRef = useRef<(event: PointerEvent) => void>(() => {});
  const moveRef = useRef<(event: PointerEvent) => void>(() => {});
  const upRef = useRef<(event: PointerEvent) => void>(() => {});
  const t = useSnap(timelineStore, (state) => state.t);
  const playing = useSnap(timelineStore, (state) => state.playing);
  const mode = useSnap(timelineStore, (state) => state.mode);
  const selection = useSnap(timelineStore, (state) => state.selection);
  const total = useSnap(sceneStore, (state) =>
    state.scene === null ? 0 : state.scene.clips.reduce((sum, clip) => sum + clip.duration, 0),
  );

  /**
   * 静止态要的那一层"编辑器 chrome"：三态可见面 + 选中框 + 框选带。
   * 直接读 store 而不是读 props：指针回调只在挂载时绑一次，闭包里的 props 会旧。
   */
  const chrome = (): RenderOpts => {
    const island = islandRef.current;
    const now = timelineStore.get();
    const at = island?.t() ?? 0;
    // D11：编辑 / 骨架态按"入场已完成"求值。摆位与命中都要看见完整构图——
    // t=0.2 时那张 0.4 秒才入场的卡片必须是白色可见的，不是半透明的中间帧。
    const edit = now.mode !== 'object';
    const frame = frameAt(stage, at, { edit });
    return {
      edit,
      only: visibleIn(now.mode, now.selection, frame.instances, stage.materials),
      overlay: (raster, painted) => drawOverlay(raster, stage, now.selection.shapes, painted, bandRef.current),
    };
  };

  downRef.current = (event) => {
    const island = islandRef.current;
    if (island === null || event.button !== 0) return;
    const point = toCanvasPoint(island.canvas, event);
    const hit = island.hitAll(point.x, point.y)[0] ?? null;
    if (hit !== null) {
      dispatchSession({ k: 'select', id: hit, additive: event.shiftKey });
      return;
    }
    // 空白：开框选。Shift 在空白上不清空已选（加选的下一次点击才是意图）。
    dragRef.current = point;
    bandRef.current = { x: point.x, y: point.y, w: 0, h: 0 };
    // 合成事件（探针）没有真实 pointerId，捕获会抛 InvalidPointerId：抓不抓得到都不影响框选。
    try {
      island.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* 没有指针可捕获：指针已经在画布上，事件照样来 */
    }
  };

  moveRef.current = (event) => {
    const island = islandRef.current;
    if (island === null || dragRef.current === null) return;
    bandRef.current = normRect(dragRef.current, toCanvasPoint(island.canvas, event));
    island.render(island.t(), chrome());
  };

  upRef.current = (event) => {
    const island = islandRef.current;
    if (island === null || dragRef.current === null) return;
    const from = dragRef.current;
    dragRef.current = null;
    const band = bandRef.current;
    bandRef.current = null;
    if (band !== null && band.w > 2 && band.h > 2) {
      const at = island.t();
      const frame = frameAt(stage, at);
      const boxes = frame.instances.map((view) => ({
        id: view.id,
        box: screenBoxOf(stage, at, view.box, undefined, view.depth),
      }));
      dispatchSession({ k: 'select.box', ids: boxSelect(band, boxes) });
    } else if (island.hitAll(from.x, from.y).length === 0) {
      // 原地按一下空白（没拖出框）= 清空选中，与 draw 的"点空白取消"同义。
      dispatchSession({ k: 'select.clear' });
    }
    try {
      island.canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* 同上：没捕获过就没有可释放的 */
    }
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
    island.render(0, chrome());

    const down = (event: PointerEvent): void => downRef.current(event);
    const move = (event: PointerEvent): void => moveRef.current(event);
    const up = (event: PointerEvent): void => upRef.current(event);
    island.canvas.addEventListener('pointerdown', down);
    island.canvas.addEventListener('pointermove', move);
    island.canvas.addEventListener('pointerup', up);
    return () => {
      island.canvas.removeEventListener('pointerdown', down);
      island.canvas.removeEventListener('pointermove', move);
      island.canvas.removeEventListener('pointerup', up);
      island.destroy();
      islandRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 读的是最新 store，不参与依赖
  }, [stage]);

  // 静止态：`t` / 三态 / 选中变了才画一帧（seek、暂停回写、切模式都走这里）。
  useEffect(() => {
    islandRef.current?.render(t, timelineStore.get().playing ? {} : chrome());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 是函数，语义等价于 mode/selection/stage
  }, [t, stage, mode, selection]);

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
