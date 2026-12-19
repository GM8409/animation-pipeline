// 画布指针 · 移动（从 `canvas-pointer-handlers.ts` 按阶段拆出，前半段悬停/拖动，后半段姿态与拖柄）。
import { panBy } from '../../viewport.ts';
import { angleAt, partHandlesOf } from './paint-geom.ts';
import { hitHandle, inBox } from './paint-canvas-geom.ts';
import { dragOriginOf, dragTipOf } from '../../../runtime/interpreters/fig-struct.ts';
import { hiddenPart, lockedPart } from './paint-canvas-down.ts';
import { hitBone } from './paint-geom.ts';
import { hitBoneJoint } from './paint-bone-hit.ts';
import type { SuperHot } from './paint-super-pick.ts';
import { brushExtend } from './paint-canvas-brush.ts';
import { pixelOf } from './paint-canvas-field.ts';
import { hitPoint, movedPoints } from './paint-points.ts';
import { superHitOf } from './paint-super-pick.ts';
import { poseAfterDrag, solvePoseTo } from '../ops/paint-pose.ts';
import { cursorOf } from './canvas-pointer-ctx.ts';
import { refPointerMove } from './canvas-pointer-ref.ts';
import type { CanvasPointerEv as Ev, DragRefs, PointerCtx } from './canvas-pointer-ctx.ts';

const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;

function requestFrame(fn: () => void): number {
  return typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(fn)
    : (setTimeout(fn, 16) as unknown as number);
}

/** 取消尚未执行的橡皮预览帧（抬手时要先收掉，避免旧帧覆盖刚提交的结果）。 */
export function cancelEraseFrame(refs: DragRefs): void {
  const id = refs.eraseRafRef.current;
  if (id === null) return;
  refs.eraseRafRef.current = null;
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id);
}

/** 橡皮预览按 rAF 合帧：pointermove 只记最新点，一帧只算一次预览 proto + repaint。 */
function queueErasePreview(ctx: PointerCtx, point: { readonly x: number; readonly y: number } | null): void {
  const { props, io, refs } = ctx;
  if (point !== null) refs.eraseRef.current = point;
  if (refs.eraseRef.current === null) return;
  if (refs.eraseRafRef.current === null) {
    refs.eraseRafRef.current = requestFrame(() => {
      refs.eraseRafRef.current = null;
      const latest = refs.eraseRef.current;
      if (latest === null) return;
      const preview = props.onErase?.(latest, false);
      if (preview !== undefined) refs.overrideRef.current = preview === null ? null : { bone: '', proto: preview };
      io.repaint();
    });
  }
}

/** 前半段：手绘 / 创建 / 拾取 / 框选 / 组变换 / 平移。返回 true = 这一下已被消费。 */
export function canvasMoveA(ctx: PointerCtx, event: Ev): boolean {
  const { props, io, refs, editing, localOf } = ctx;
  const { superPick = false, createTool, edit = false, fieldOn = false, eraseActive = false } = props;
  const { viewRef, fitRef, repaint } = io;
  const { marquee, dragMove, rotate, scales, rig, create } = editing;
  const { brushRef, eraseRef, eraseCursorRef } = refs;

  // 橡皮开着：光标圈跟着指针走（draw 的 drawBrushGhost），悬停和拖动都要重绘。
  if (eraseActive) {
    const cursor = cursorOf(io.canvasRef.current, event);
    if (cursor !== null) eraseCursorRef.current = cursor;
    // 拖动中先由下面的橡皮分支统一重绘（预览 proto 更新后一次画完），悬停才在这里重绘。
    if (eraseRef.current === null) repaint();
  }
  // 中键平移最优先：按下时已占 panRef，拖动横跨画笔 / 创建 / 超级选择 / 权重等所有分支。
  const pan = refs.panRef.current;
  if (pan !== null) {
    const el = io.canvasRef.current;
    const fit = fitRef.current;
    if (el === null || fit === null) return true;
    // 平移量按 CSS px：panRef 存的是客户端绝对坐标，直接减，不乘后备缓冲比例。
    const dx = event.clientX - pan.x;
    const dy = event.clientY - pan.y;
    viewRef.current = panBy(viewRef.current ?? fit, dx, dy);
    refs.panRef.current = { x: event.clientX, y: event.clientY };
    repaint();
    return true;
  }
  if (refPointerMove(ctx, event)) return true;
  // 引力场开着：记光标 CSS px，给场景画半径圈（draw 的 drawField）。
  if (fieldOn && edit) {
    const el = io.canvasRef.current;
    if (el !== null) {
      const r = el.getBoundingClientRect();
      refs.fieldCursorRef.current = { x: event.clientX - r.left, y: event.clientY - r.top };
      repaint();
    }
  }
  // 绑定拾取悬停：'bone' 高亮骨、'part' 高亮实例，压暗其余由画布层负责。
  if (props.bindPick) return bindPickHover(ctx, event);
  if (brushRef.current !== null) {
    const point = localOf(event);
    if (point !== null) brushRef.current = brushExtend(brushRef.current, point, props.onBrushStroke);
    return true;
  }
  if (eraseRef.current !== null) {
    const point = localOf(event);
    if (point === null) repaint();
    else queueErasePreview(ctx, point);
    return true;
  }
  if (createTool !== null) {
    const point = localOf(event);
    const cam = viewRef.current ?? fitRef.current;
    if (point !== null && cam !== null && create.move(point, 9 / cam.scale)) return true;
  }
  const point = localOf(event);
  if (superPick && point !== null) return superPickHover(ctx, event, point);
  if (props.weight?.active && point !== null) {
    refs.weightAtRef.current = point;
    if (refs.weightDragRef.current) {
      props.weight.drag(point, event.altKey);
      repaint();
      return true;
    }
    repaint();
  }
  if (point !== null && marquee.move(point, (viewRef.current ?? fitRef.current)?.scale ?? 1)) return true;
  if (point !== null && rig.move(point)) return true;
  if (point !== null && scales.move(point)) return true;
  if (point !== null && rotate.move(point)) return true;
  if (point !== null && dragMove.move(point, (viewRef.current ?? fitRef.current)?.scale ?? 1)) return true;
  return false;
}

/** 绑定拾取悬停：'bone' 高亮骨、'part' 高亮实例，压暗其余由画布层负责。 */
function bindPickHover(ctx: PointerCtx, event: Ev): boolean {
  const { props, io, refs, localOf, setCursor } = ctx;
  const point = localOf(event);
  const cam = io.viewRef.current ?? io.fitRef.current;
  let hot: SuperHot | null = null;
  if (cam !== null && point !== null) {
    if (props.bindPickMode === 'part') {
      const hit = [...io.partsRef.current].reverse().find(
        (item) => !lockedPart(props.proto, item.id) && !hiddenPart(props.proto, item.id) && inBox(point, item.box),
      );
      hot = hit !== undefined ? { part: hit.id, bone: null, x: point.x, y: point.y } : { part: null, bone: null, x: point.x, y: point.y };
    } else {
      const joint = hitBoneJoint(io.sticksRef.current, point, 10 / cam.scale);
      const bone = joint !== null ? joint.id : hitBone(io.sticksRef.current, point, 7 / cam.scale);
      hot = bone !== null ? { part: null, bone, x: point.x, y: point.y } : { part: null, bone: null, x: point.x, y: point.y };
    }
  }
  refs.bindHotRef.current = hot;
  setCursor('crosshair');
  io.repaint();
  return true;
}

/** 超级选择悬停：全程十字丝，命中与否由压暗 + 高亮 + 标签表达，不借光标形状。 */
function superPickHover(ctx: PointerCtx, event: Ev, point: { readonly x: number; readonly y: number }): boolean {
  const { props, io, refs, setCursor } = ctx;
  const cam = io.viewRef.current ?? io.fitRef.current;
  if (cam === null) return true;
  refs.superHotRef.current = superHitOf(point, props.proto, io.sticksRef.current, io.partsRef.current, cam.scale);
  setCursor('crosshair');
  io.repaint();
  return true;
}

/** 后半段的前四支：骨姿态 / 引力场 / 拖点 / 改盒；命中返回 true（本轮移动已消费）。 */
function movePoseOrBuffer(
  ctx: PointerCtx,
  point: { x: number; y: number } | null,
  fieldPx: { x: number; y: number } | null,
): boolean {
  const { props, io, refs } = ctx;
  const { proto, part = null } = props;
  const { repaint } = io;
  const { field } = ctx.editing;
  const { resizeRef, poseDragRef, pointDragRef, pointPreviewRef, poseRef, ikRef } = refs;
  const poseDrag = poseDragRef.current;
  if (poseDrag !== null) {
    if (point === null) return true;
    const currentPose = refs.posePreviewRef.current ?? poseRef.current;
    const next = poseDrag.ik && ikRef.current !== null
      ? solvePoseTo(proto, currentPose, ikRef.current, point)
      : { ...currentPose, [poseDrag.bone]: poseAfterDrag(poseDrag.p0, poseDrag.a0, angleAt(poseDrag.joint, point)) };
    refs.posePreviewRef.current = next;
    // 画布按帧吃本地替身直接重绘；姿态坞数值 / props.pose 每 100ms 同步一次、松手提交最终值，
    // 避免 pointermove 高频触发整棵 PaintArea 重渲（这是姿态拖动卡顿的头号热点）。
    const now = typeof performance === 'undefined' ? Date.now() : performance.now();
    if (now - refs.poseSyncRef.current >= 100) {
      refs.poseSyncRef.current = now;
      refs.onPoseRef.current(poseDrag.bone, next);
    }
    repaint();
    return true;
  }
  const fieldPoints = field.move(fieldPx);
  if (fieldPoints !== null) {
    if (part !== null) pointPreviewRef.current = { part, points: fieldPoints };
    repaint();
    return true;
  }
  const pointDrag = pointDragRef.current;
  if (pointDrag !== null) {
    if (point === null) return true;
    const handles = partHandlesOf(proto, pointDrag.part);
    if (handles === null) return true;
    const from = handles.toLocal(pointDrag.start);
    const to = handles.toLocal(point);
    const points = movedPoints(pointDrag.points0, pointDrag.indices ?? [pointDrag.index], to.x - from.x, to.y - from.y);
    pointDragRef.current = { ...pointDrag, changed: true };
    pointPreviewRef.current = { part: pointDrag.part, points };
    repaint();
    return true;
  }
  const resize = resizeRef.current;
  if (resize !== null) {
    const handles = partHandlesOf(proto, resize.part);
    if (handles === null || point === null) return true;
    resizeRef.current = { ...resize, box: handles.boxFrom(resize.index, point), changed: true };
    repaint();
    return true;
  }
  return false;
}

/** 后半段：姿态 / 字段 / 拖点 / 改盒 / 悬浮光标 / 骨拖。 */
export function canvasMoveB(ctx: PointerCtx, event: Ev): void {
  const { props, io, refs, localOf, setCursor } = ctx;
  const { proto, part = null, edit = false, showBones } = props;
  const { viewRef, fitRef, repaint } = io;
  const point = localOf(event);
  const fieldPx = pixelOf(io.canvasRef.current, event);
  if (movePoseOrBuffer(ctx, point, fieldPx)) return;
  const drag = refs.dragRef.current;
  if (drag === null) {
    if (edit) {
      const handles = part === null ? null : partHandlesOf(proto, part);
      const cam = viewRef.current ?? fitRef.current;
      const over = handles !== null && handles.points !== null && point !== null && cam !== null && hitPoint(handles.points, point, 9 / cam.scale) >= 0;
      // 编辑态：悬停点 = 手型，其余正常箭头；加点工具不再发十字丝。
      setCursor(over ? 'pointer' : 'default');
      return;
    }
    // 只在没拖的时候换光标：拖到一半光标跳来跳去会让人以为抓丢了。
    const cam = viewRef.current ?? fitRef.current;
    if (cam === null) return;
    const handles = part !== null && !showBones ? partHandlesOf(proto, part) : null;
    const onCorner = handles !== null && point !== null && hitHandle([...handles.corners, ...handles.sides], point, 12 / cam.scale) >= 0;
    // 对象 / 骨架态：角落改盒 = 尺寸箭头，其余正常箭头；骨架与创建工具不再发十字丝。
    setCursor(onCorner ? 'nwse-resize' : 'default');
    return;
  }
  if (point === null) return;
  if (drag.which === 'origin') {
    const next = dragOriginOf(proto, drag.bone, point.x, point.y);
    refs.overrideRef.current = {
      bone: drag.bone,
      proto: next.proto,
      change: { k: 'origin', bone: drag.bone, wx: point.x, wy: point.y },
    };
    repaint();
    return;
  }
  const unit = proto.unit ?? 1;
  const dx = point.x - drag.joint.x;
  const dy = point.y - drag.joint.y;
  const worldAng = round4((Math.atan2(dy, dx) * 180) / Math.PI);
  const len = Math.max(0.02, round4(Math.hypot(dx, dy) / unit));
  const next = dragTipOf(proto, drag.bone, worldAng, len, undefined);
  refs.overrideRef.current = {
    bone: drag.bone,
    proto: next.proto,
    change: { k: 'end', bone: drag.bone, worldAng, len },
  };
  repaint();
}

export function canvasMove(ctx: PointerCtx, event: Ev): void {
  if (canvasMoveA(ctx, event)) return;
  canvasMoveB(ctx, event);
}