// 画布指针交互的装配（P1 ⑦）：refs / 子钩子 / 光标 / ctx，再把 down-move-up 交给 handlers。
//
// 拆成四个文件是为了各自落在 80 行以内，且按"一次拖动里谁说了算"分层：
//   canvas-pointer-ctx.ts       类型（本文件产出、handlers 消费）
//   canvas-pointer-handlers.ts  三个阶段的优先级与动作
//   本文件                      状态与装配
import { useEffect, useRef, useState } from 'react';
import { usePaintFieldDrag } from './paint-canvas-field.ts';
import { usePaintCreate } from './paint-canvas-create.ts';
import { eventLocalOf } from './paint-canvas-move.ts';
import { usePaintMarquee } from '../hooks/usePaintMarquee.ts';
import { usePaintMoveDrag } from '../hooks/usePaintMoveDrag.ts';
import { usePaintRotate } from '../hooks/usePaintRotate.ts';
import { usePaintScales } from '../hooks/usePaintScales.ts';
import { usePaintRig } from '../hooks/usePaintRig.ts';
import { canvasDown, canvasMove, canvasUp } from './canvas-pointer-handlers.ts';
import type { CanvasIo, DragRefs, PointerCtx } from './canvas-pointer-ctx.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';

function useDragRefs(props: PaintCanvasProps): DragRefs {
  const refs: DragRefs = {
    overrideRef: useRef(null),
    superHotRef: useRef(null),
    bindHotRef: useRef(null),
    brushRef: useRef(null),
    eraseRef: useRef(null),
    eraseRafRef: useRef<number | null>(null),
    dragRef: useRef(null),
    poseDragRef: useRef(null),
    posePreviewRef: useRef(null),
    poseSyncRef: useRef(0),
    refDragRef: useRef(null),
    panRef: useRef(null),
    weightDragRef: useRef(false),
    weightAtRef: useRef(null),
    resizeRef: useRef(null),
    pointPreviewRef: useRef(null),
    fieldCursorRef: useRef(null),
    eraseCursorRef: useRef(null),
    pointDragRef: useRef(null),
    angRef: useRef(props.onAng),
    onBoneEditRef: useRef(props.onBoneEdit ?? (() => undefined)),
    onPoseRef: useRef(props.onPose),
    onBindRef: useRef(props.onBindPart ?? (() => undefined)),
    poseRef: useRef(props.pose ?? {}),
    ikRef: useRef<readonly string[] | null>(props.ik ?? null),
    ikOnRef: useRef(props.ikOn ?? true),
    boxRef: useRef(props.onBox),
  };
  // 回调每帧都可能是新闭包：拖到一半换引用会让"抬手那一下"调用到旧回调。
  refs.angRef.current = props.onAng;
  refs.onBoneEditRef.current = props.onBoneEdit ?? (() => undefined);
  refs.onPoseRef.current = props.onPose;
  refs.onBindRef.current = props.onBindPart ?? (() => undefined);
  refs.poseRef.current = props.pose ?? {};
  refs.ikRef.current = props.ik ?? null;
  refs.ikOnRef.current = props.ikOn ?? true;
  refs.boxRef.current = props.onBox;
  return refs;
}

export function useCanvasPointer(props: PaintCanvasProps, io: CanvasIo) {
  const { proto, bone, createTool, createOpts = {}, finishKey = 0, cancelKey = 0, part = null,
    fieldOn = false, fieldR = 14, onFieldPoints, onPickParts = () => undefined,
    onDraftPart, onDraftBone, onBoneDraft, onCreateDone, onCreateDiscard } = props;
  const { canvasRef, viewRef, fitRef, partsRef, repaint } = io;
  const refs = useDragRefs(props);
  // 光标位置始终记着（不只引力场开着时）：悬浮工具条也在画布矩形内，点「引力场」
  // 按钮时鼠标位置已经是画布 CSS px，fieldOn 一变重绘就能立刻在鼠标周围画出范围圈。
  useEffect(() => {
    const track = (event: PointerEvent): void => {
      const el = canvasRef.current;
      if (el === null) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      refs.fieldCursorRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    window.addEventListener('pointermove', track, true);
    return () => window.removeEventListener('pointermove', track, true);
  }, [canvasRef, refs.fieldCursorRef]);
  const [cursor, setCursor] = useState('grab');
  const field = usePaintFieldDrag({
    proto,
    part,
    on: fieldOn && (props.edit ?? false),
    radius: fieldR,
    // 引力场半径按 CSS 短边：后备缓冲 ×dpr，不能读 canvas.width。
    canvas: () => {
      const c = canvasRef.current;
      if (c === null) return null;
      const rect = c.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    },
    fit: () => viewRef.current ?? fitRef.current,
    onCommit: (id, points) => onFieldPoints?.(id, points),
  });
  const marquee = usePaintMarquee(partsRef, onPickParts, repaint);
  const editing = {
    field,
    marquee,
    marqueeRef: marquee.marqueeRef,
    dragMove: usePaintMoveDrag(repaint),
    rotate: usePaintRotate(repaint),
    scales: usePaintScales(repaint),
    rig: usePaintRig(repaint),
    create: usePaintCreate({ proto, bone, createTool, createOpts, onDraftPart, onDraftBone, onBoneDraft, onCreateDone, onCreateDiscard, finishKey, cancelKey, repaint }),
  };
  /** 指针 → 素材局部坐标（画布被 CSS 缩放过，`offsetX` 是 CSS 像素，要先换算）。 */
  const localOf = (event: { readonly clientX: number; readonly clientY: number }): { x: number; y: number } | null =>
    eventLocalOf(canvasRef.current, viewRef.current ?? fitRef.current, event);
  const ctx: PointerCtx = { props, io, refs, editing, localOf, setCursor };

  return {
    down: (event: Parameters<typeof canvasDown>[1]) => canvasDown(ctx, event),
    move: (event: Parameters<typeof canvasMove>[1]) => canvasMove(ctx, event),
    up: () => canvasUp(ctx),
    localOf,
    cursor,
    setCursor,
    create: editing.create,
    rig: editing.rig,
    scales: editing.scales,
    rotate: editing.rotate,
    dragMove: editing.dragMove,
    marquee: editing.marquee,
    superHotRef: refs.superHotRef,
    bindHotRef: refs.bindHotRef,
    fieldCursorRef: refs.fieldCursorRef,
    eraseCursorRef: refs.eraseCursorRef,
    weightAtRef: refs.weightAtRef,
    overrideRef: refs.overrideRef,
    resizeRef: refs.resizeRef,
    pointPreviewRef: refs.pointPreviewRef,
    posePreviewRef: refs.posePreviewRef,
    refDragRef: refs.refDragRef,
  };
}
