// 剪辑页画布的全部会话件：refs、订阅、chrome/指针/滚轮/适配接线、挂孤岛、静止帧、播放时钟。
//
// 壳（`CanvasArea`）只把 `hostRef` 摆进 JSX；这里的订阅与 effect 都不回写 store 的 `t`，
// 破了任何一条，`__perf.renders === 0` 就再也测不出来（见 `CanvasArea.tsx` 头三条纪律）。
import { useRef } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { useSnap } from '../../store/useSnap.ts';
import { sceneStore } from '../../scene-store.ts';
import { timelineStore } from '../state.ts';
import type { Island } from '../canvas/island.ts';
import type { Pt } from '../canvas/interact.ts';
import type { DragState } from '../canvas/drag.ts';
import type { Viewport } from '../../viewport.ts';
import { IDENTITY } from '../../viewport.ts';
import { makeChrome } from '../canvas/canvas-chrome.ts';
import { makeFitHandler, makeWheelHandler } from '../canvas/canvas-viewport.ts';
import { useCanvasIsland } from './useCanvasIsland.ts';
import { useCanvasClock } from './useCanvasClock.ts';
import { useCanvasPointer } from './useCanvasPointer.ts';
import { useCanvasStaticFrame } from './useCanvasStaticFrame.ts';
import { useMoveInstance } from './useMoveInstance.ts';

export function useCanvasArea(stage: Stage): { readonly hostRef: { current: HTMLDivElement | null } } {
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
  const chrome = makeChrome({ island: () => islandRef.current, view: viewRef, drag: dragRef, band: bandRef, stage });

  // 指针三段在 `canvas/pointer.ts`：依赖全是 ref + store + 一个命令函数；接线收进 `useCanvasPointer`。
  const pointer = useCanvasPointer({
    island: () => islandRef.current,
    stage,
    chrome,
    view: viewRef,
    pan: panRef,
    drag: dragRef,
    bandStart: bandStartRef,
    band: bandRef,
    commitMove: (clipId, ids, delta) => commitMoveRef.current(clipId, ids, delta),
    down: downRef,
    move: moveRef,
    up: upRef,
  });

  /** 滚轮：以指针为锚缩放（不做锚点的话，滚一下画面就往左上飞）。 */
  const wheelRef = useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = makeWheelHandler({ island: () => islandRef.current, view: viewRef, chrome, stage });

  /** 双击 = 适配窗口（把整块输出塞回画布，留 16px 边）。 */
  const fitRef = useRef<() => void>(() => {});
  fitRef.current = makeFitHandler({ island: () => islandRef.current, view: viewRef, chrome, stage });

  useCanvasIsland({
    host: hostRef,
    island: islandRef,
    drag: dragRef,
    bandStart: bandStartRef,
    band: bandRef,
    view: viewRef,
    pan: panRef,
    down: downRef,
    move: moveRef,
    up: upRef,
    wheel: wheelRef,
    fit: fitRef,
    pointer,
    chrome,
    stage,
  });

  useCanvasStaticFrame(islandRef, chrome, t, stage, selection);

  useCanvasClock(islandRef, playing, total, stage);

  return { hostRef };
}
