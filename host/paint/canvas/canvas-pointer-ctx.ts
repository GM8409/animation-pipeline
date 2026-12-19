// 画布指针交互的共享上下文（P1 ⑦）：拖动态、子钩子、光标与坐标换算，装在一个对象里。
//
// handlers 之间不互相调用、只读这份 ctx；每个 handler 开头解构一次，函数体因此能各自
// 落在 80 行以内（check-size 的单函数硬线）。
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Stick } from '../../../runtime/bones.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { FigProto } from '../../../contract/fig-types.ts';
import type { Viewport } from '../../viewport.ts';
import type { Fit } from './paint-geom.ts';
import type { SuperHot } from './paint-super-pick.ts';
import type { BrushDrag } from './paint-canvas-brush.ts';
import type { usePaintFieldDrag } from './paint-canvas-field.ts';
import type { usePaintCreate } from './paint-canvas-create.ts';
import type { usePaintMarquee } from '../hooks/usePaintMarquee.ts';
import type { usePaintMoveDrag } from '../hooks/usePaintMoveDrag.ts';
import type { usePaintRotate } from '../hooks/usePaintRotate.ts';
import type { usePaintScales } from '../hooks/usePaintScales.ts';
import type { usePaintRig } from '../hooks/usePaintRig.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';
import type { RefDragState } from './paint-ref-types.ts';

export type CanvasPointerEv = ReactPointerEvent<HTMLCanvasElement>;

/** 指针换算成画布 CSS px：橡皮光标圈用，和素材坐标 / 后备缓冲比例无关。 */
export function cursorOf(
  el: HTMLCanvasElement | null,
  event: { readonly clientX: number; readonly clientY: number },
): { readonly x: number; readonly y: number } | null {
  if (el === null) return null;
  const rect = el.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

export interface CanvasIo {
  readonly canvasRef: { current: HTMLCanvasElement | null };
  readonly viewRef: { current: Viewport | null };
  readonly fitRef: { current: Fit | null };
  readonly sticksRef: { current: readonly Stick[] };
  readonly partsRef: { current: readonly { readonly id: string; readonly box: Box }[] };
  readonly spaceRef: { current: boolean };
  readonly repaint: () => void;
}

/** 一次拖动 / 一次笔画 / 一次框选的"进行中"状态。松手就清，不落盘。 */
export interface DragRefs {
  overrideRef: { current: { bone: string; ang?: number; proto?: FigProto; change?: BoneEdit } | null };
  superHotRef: { current: SuperHot | null };
  /** 绑定拾取的悬停候选（骨 / 实例）；只参与高亮，不落盘。 */
  bindHotRef: { current: SuperHot | null };
  brushRef: { current: BrushDrag | null };
  eraseRef: { current: { x: number; y: number } | null };
  /** 橡皮拖动预览的 rAF 合帧句柄：同一帧多次 pointermove 只算一次预览。 */
  eraseRafRef: { current: number | null };
  dragRef: { current: { bone: string; joint: { x: number; y: number }; which: 'origin' | 'end' } | null };
  poseDragRef: { current: { bone: string; joint: { x: number; y: number }; a0: number; p0: number; ik: boolean } | null };
  /** 姿态拖动中的本地替身：每帧只重画画布，不把整棵 PaintArea 重新渲染。 */
  posePreviewRef: { current: Readonly<Record<string, number>> | null };
  /** 拖动中把姿态同步给 React（姿态坞数值 / props.pose）的节流时间戳。 */
  poseSyncRef: { current: number };
  /** 参考图拖动（待定框定 / 解锁参考层拖框 / 拖角缩放）：拖动中只改预览，抬手才落盘。 */
  refDragRef: { current: RefDragState | null };
  panRef: { current: { x: number; y: number } | null };
  weightDragRef: { current: boolean };
  weightAtRef: { current: { x: number; y: number } | null };
  resizeRef: { current: { part: string; index: number; box: Box; changed: boolean } | null };
  pointPreviewRef: { current: { part: string; points: readonly (readonly [number, number])[] } | null };
  /** 引力场开启时的光标位置（CSS px）：只画半径圈，不参与命中。 */
  fieldCursorRef: { current: { x: number; y: number } | null };
  /** 橡皮悬停 / 拖动时的光标位置（CSS px）：draw 的 drawBrushGhost 圈，只画不参与命中。 */
  eraseCursorRef: { current: { x: number; y: number } | null };
  pointDragRef: {
    current: {
      part: string;
      index: number;
      /** ⑪ 拖边 = 两端点、拖面 = 整面顶点；缺省 = 只拖 index 那一个点。 */
      indices?: readonly number[];
      start: { x: number; y: number };
      points0: readonly (readonly [number, number])[];
      changed: boolean;
    } | null;
  };
  angRef: { current: PaintCanvasProps['onAng'] };
  onBoneEditRef: { current: NonNullable<PaintCanvasProps['onBoneEdit']> };
  onPoseRef: { current: PaintCanvasProps['onPose'] };
  onBindRef: { current: NonNullable<PaintCanvasProps['onBindPart']> };
  poseRef: { current: NonNullable<PaintCanvasProps['pose']> };
  ikRef: { current: readonly string[] | null };
  ikOnRef: { current: NonNullable<PaintCanvasProps['ikOn']> };
  boxRef: { current: PaintCanvasProps['onBox'] };
}

export interface EditingHandles {
  readonly field: ReturnType<typeof usePaintFieldDrag>;
  readonly marquee: ReturnType<typeof usePaintMarquee>;
  readonly marqueeRef: { current: { a: { x: number; y: number }; b: { x: number; y: number }; add: boolean; moved: boolean } | null };
  readonly dragMove: ReturnType<typeof usePaintMoveDrag>;
  readonly rotate: ReturnType<typeof usePaintRotate>;
  readonly scales: ReturnType<typeof usePaintScales>;
  readonly rig: ReturnType<typeof usePaintRig>;
  readonly create: ReturnType<typeof usePaintCreate>;
}

export interface PointerCtx {
  readonly props: PaintCanvasProps;
  readonly io: CanvasIo;
  readonly refs: DragRefs;
  readonly editing: EditingHandles;
  readonly localOf: (event: { readonly clientX: number; readonly clientY: number }) => { x: number; y: number } | null;
  readonly setCursor: (cursor: string) => void;
}
