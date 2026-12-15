// 画布的 down / move / up（P1 ⑦ 从 `PaintCanvas.tsx` 切出；move 再分两段以守住 80 行）。
//
// 顺序就是 draw 的优先级，别在拆段时打乱：手绘 / 橡皮 → 创建 → 超级选择 → 归点 → 框选 /
// 组变换 → 平移 → 姿态 / 字段 / 拖点 / 改盒 → 悬停光标 → 骨拖。
import type { PointerEvent as ReactPointerEvent } from 'react';
import { panBy } from '../../viewport.ts';
import { angleAt, partHandlesOf } from './paint-geom.ts';
import { parentWorldAng } from './paint-bone-hit.ts';
import { hitHandle, round1, inBox } from './paint-canvas-geom.ts';
import { canvasPointerDown, hiddenPart, lockedPart } from './paint-canvas-down.ts';
import { hitBone } from './paint-geom.ts';
import { hitBoneJoint } from './paint-bone-hit.ts';
import type { SuperHot } from './paint-super-pick.ts';
import { brushExtend, brushFinish, brushStart } from './paint-canvas-brush.ts';
import { pixelOf } from './paint-canvas-field.ts';
import { hitPoint, movedPoints } from './paint-points.ts';
import { superHitOf } from './paint-super-pick.ts';
import { calClickIn } from './paint-ref.ts';
import { rigObbOf, rigScopeOf } from './paint-rig.ts';
import { poseAfterDrag, solvePoseTo } from '../ops/paint-pose.ts';
import type { PointerCtx } from './canvas-pointer-ctx.ts';

type Ev = ReactPointerEvent<HTMLCanvasElement>;

export function canvasDown(ctx: PointerCtx, event: Ev): void {
  const { props, io, refs, editing, localOf } = ctx;
  const { proto, width, height, part = null, parts = [], edit = false, editSub = 'point', addMode = null,
    weight = null, showBones, boneEdit = false, poseMode = false, bindPick = false, objectMode = false,
    superPick = false, brushActive = false, eraseActive = false, fieldOn = false, refView = null,
    selBones = [], pullMode = false, facePick = null, createTool, onPick = () => undefined,
    onPickPart = () => undefined, onPullPart = () => undefined, onSuperPick = () => undefined,
    onPickPoint, onPickSecond, onAddPoint, onPickEdge, onPickFace, onPickFaceSplit, onInsertPoint,
    onPickParts = () => undefined, onPoseBegin, bindPickMode = null, onBindBone, onBindPart, onBindCancel } = props;
  const { canvasRef: ref, viewRef, fitRef, sticksRef, partsRef, spaceRef } = io;
  const { field, marqueeRef, dragMove, rotate, scales, rig, create } = editing;
  const { weightAtRef, weightDragRef, panRef, dragRef, poseDragRef, pointDragRef, resizeRef, ikRef, ikOnRef, poseRef, onBindRef } = refs;

  // 右键只开对象菜单，不参与选择 / 拖动；否则按下即清空选择，菜单拿不到选中集。
  if (event.button === 2) {
    if (bindPick) onBindCancel?.();
    return;
  }
  // 首次按下就把"适配"冻住：拖动 / 缩放时视图不能跟着内容重新 fit。
  if (viewRef.current === null && fitRef.current !== null) viewRef.current = fitRef.current;
  // 中键永远最优先：平移横跨所有模式（画笔 / 橡皮 / 引力场 / 拉件 / 超级选择都不能吃掉）。
  if (event.button === 1) {
    refs.panRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    return;
  }
  const point = localOf(event); const fit = fitRef.current;
  if (point === null || fit === null) return;
  const fieldPx = pixelOf(ref.current, event);
  if (refView !== null) {
    const rrect = ref.current?.getBoundingClientRect();
    const size = rrect === undefined ? { width, height } : { width: rrect.width, height: rrect.height };
    if (calClickIn(refView, viewRef.current ?? fit, size, point)) return;
  }
  if (brushActive) { refs.brushRef.current = brushStart(point, props.onBrushStroke); event.currentTarget.setPointerCapture(event.pointerId); return; }
  if (eraseActive) { refs.eraseRef.current = point; props.onErase?.(point, false); event.currentTarget.setPointerCapture(event.pointerId); return; }
  if (edit && fieldOn && field.begin(fieldPx ?? point)) { event.currentTarget.setPointerCapture(event.pointerId); return; }
  // 迁入实例（M3-04）：只拾取部件；点空处传空串，由调用方给原因并留在拾取态。
  if (pullMode) { onPullPart(superHitOf(point, proto, sticksRef.current, partsRef.current, (viewRef.current ?? fit).scale).part ?? ''); return; }
  if (superPick) {
    // 超级选择只做拾取：骨优先；部件按底层→顶层找第一个命中的，点透上层。
    const hot = superHitOf(point, proto, sticksRef.current, partsRef.current, (viewRef.current ?? fit).scale);
    if (hot.bone !== null) onPick(hot.bone, event.shiftKey);
    else if (hot.part !== null) onPickPart(hot.part, event.shiftKey);
    else return;
    if (!event.shiftKey) onSuperPick(false);
    return;
  }
  canvasPointerDown({
    event, point, cam: viewRef.current ?? fit, proto, part, parts, multi: parts.length > 1,
    space: spaceRef.current, showBones, boneEdit, poseMode, bindPick, edit, editSub, addMode, weight,
    weightAtRef, weightDragRef, sticks: sticksRef.current, boxes: partsRef.current, panRef, dragRef,
    poseDragRef, pointDragRef, resizeRef, moveRef: dragMove.moveRef, rotateRef: rotate.dragRef,
    scaleRef: scales.dragRef, marqueeRef, ikRef, ikOnRef, poseRef, onPoseBegin,
    createDown: (next, tolerance) => create.down(next, tolerance),
    capture: () => event.currentTarget.setPointerCapture(event.pointerId),
    bindPickMode,
    onBindBone,
    onBindPart,
    onBindCancel,
    onPick,
    rigObb: objectMode && parts.length === 0 ? rigObbOf(proto, rigScopeOf(proto, selBones)) : null,
    selBones,
    onStartRig: (mode, point0, obb, handle, scope) => rig.start(proto, scope, mode, point0, obb, handle),
    onPickPart, onPickParts, onPickPoint, onPickSecond, onAddPoint, onPickEdge, onPickFace, facePick,
    onPickFaceSplit, onInsertPoint,
  });
}

/** 前半段：手绘 / 创建 / 拾取 / 框选 / 组变换 / 平移。返回 true = 这一下已被消费。 */
export function canvasMoveA(ctx: PointerCtx, event: Ev): boolean {
  const { props, io, refs, editing, localOf, setCursor } = ctx;
  const { proto, part = null, weight = null, superPick = false, createTool, edit = false, fieldOn = false } = props;
  const { viewRef, fitRef, sticksRef, partsRef, repaint } = io;
  const { marquee, dragMove, rotate, scales, rig, create } = editing;
  const { brushRef, eraseRef } = refs;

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
  if (brushRef.current !== null) { const point = localOf(event); if (point !== null) brushRef.current = brushExtend(brushRef.current, point, props.onBrushStroke); return true; }
  if (eraseRef.current !== null) { const point = localOf(event); if (point !== null) { eraseRef.current = point; props.onErase?.(point, false); } return true; }
  if (createTool !== null) {
    const point = localOf(event);
    const cam = viewRef.current ?? fitRef.current;
    if (point !== null && cam !== null && create.move(point, 9 / cam.scale)) return true;
  }
  const point = localOf(event);
  if (superPick && point !== null) return superPickHover(ctx, event, point);
  if (weight?.active && point !== null) {
    refs.weightAtRef.current = point;
    if (refs.weightDragRef.current) {
      weight.drag(point, event.altKey);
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

/** 后半段：姿态 / 字段 / 拖点 / 改盒 / 悬浮光标 / 骨拖。 */
export function canvasMoveB(ctx: PointerCtx, event: Ev): void {
  const { props, io, refs, editing, localOf, setCursor } = ctx;
  const { proto, part = null, edit = false, showBones } = props;
  const { viewRef, fitRef, repaint } = io;
  const { field } = editing;
  const { dragRef, resizeRef, poseDragRef, pointDragRef, pointPreviewRef, overrideRef, poseRef, ikRef } = refs;
  const point = localOf(event);
  const fieldPx = pixelOf(io.canvasRef.current, event);

  const drag = dragRef.current;
  const resize = resizeRef.current;
  const poseDrag = poseDragRef.current;
  if (poseDrag !== null) {
    if (point === null) return;
    if (poseDrag.ik && ikRef.current !== null) {
      const next = solvePoseTo(proto, poseRef.current, ikRef.current, point);
      refs.onPoseRef.current(poseDrag.bone, next);
      return;
    }
    const next = poseAfterDrag(poseDrag.p0, poseDrag.a0, angleAt(poseDrag.joint, point));
    refs.onPoseRef.current(poseDrag.bone, { ...poseRef.current, [poseDrag.bone]: next });
    return;
  }
  const fieldPoints = field.move(fieldPx);
  if (fieldPoints !== null) { if (part !== null) pointPreviewRef.current = { part, points: fieldPoints }; repaint(); return; }
  const pointDrag = pointDragRef.current;
  if (pointDrag !== null) {
    if (point === null) return;
    const handles = partHandlesOf(proto, pointDrag.part);
    if (handles === null) return;
    const from = handles.toLocal(pointDrag.start);
    const to = handles.toLocal(point);
    const points = movedPoints(pointDrag.points0, pointDrag.indices ?? [pointDrag.index], to.x - from.x, to.y - from.y);
    pointDragRef.current = { ...pointDrag, changed: true };
    pointPreviewRef.current = { part: pointDrag.part, points };
    repaint();
    return;
  }
  if (resize !== null) {
    const handles = partHandlesOf(proto, resize.part);
    if (handles === null || point === null) return;
    resizeRef.current = { ...resize, box: handles.boxFrom(resize.index, point), changed: true };
    repaint();
    return;
  }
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
  const ang = round1(angleAt(drag.joint, point) - parentWorldAng(proto, drag.bone));
  overrideRef.current = { bone: drag.bone, ang };
  repaint();
}

export function canvasMove(ctx: PointerCtx, event: Ev): void {
  if (canvasMoveA(ctx, event)) return;
  canvasMoveB(ctx, event);
}

export function canvasUp(ctx: PointerCtx): void {
  const { props, io, refs, editing } = ctx;
  const { weight = null, createTool, onPoints, onBoxes = () => undefined, onRotates = () => undefined,
    onScales = () => undefined, onRigs = () => undefined, onErase, onBrushStroke } = props;
  const { repaint } = io;
  const { field, marquee, marqueeRef, dragMove, rotate, scales, rig, create } = editing;
  const { brushRef, eraseRef, panRef, weightDragRef, dragRef, resizeRef, poseDragRef, pointDragRef, pointPreviewRef, overrideRef, angRef, boxRef } = refs;

  if (brushRef.current !== null) { brushRef.current = brushFinish(brushRef.current, onBrushStroke); return; }
  if (eraseRef.current !== null) { const last = eraseRef.current; eraseRef.current = null; onErase?.(last, true); return; }
  if (field.end() !== null) { pointPreviewRef.current = null; repaint(); return; }
  panRef.current = null;
  if (weightDragRef.current) {
    weightDragRef.current = false;
    weight?.release();
    repaint();
    return;
  }
  if (createTool !== null && create.up()) {
    repaint();
    return;
  }
  if (marqueeRef.current !== null) {
    marquee.finish();
    return;
  }
  const rigEdit = rig.finish();
  if (rigEdit !== null) {
    onRigs(rigEdit.scope, rigEdit.sim);
    repaint();
    return;
  }
  const scaleEdits = scales.finish();
  if (scaleEdits !== null) {
    onScales(scaleEdits);
    repaint();
    return;
  }
  const rotateEdits = rotate.finish();
  if (rotateEdits !== null) {
    onRotates(rotateEdits);
    repaint();
    return;
  }
  if (dragMove.finish(onBoxes)) return;
  const drag = dragRef.current; const over = overrideRef.current;
  const resize = resizeRef.current;
  const poseDrag = poseDragRef.current;
  const pointDrag = pointDragRef.current;
  const pointPreview = pointPreviewRef.current;
  dragRef.current = null;
  overrideRef.current = null;
  resizeRef.current = null;
  poseDragRef.current = null;
  pointDragRef.current = null;
  pointPreviewRef.current = null;
  if (poseDrag !== null) { repaint(); return; }
  if (pointDrag !== null) {
    if (pointDrag.changed && pointPreview !== null && pointPreview.part === pointDrag.part) onPoints?.(pointDrag.part, pointPreview.points);
    repaint();
    return;
  }
  if (resize !== null) { if (resize.changed) boxRef.current(resize.part, resize.box); repaint(); return; }
  if (drag !== null && over !== null && over.bone === drag.bone) angRef.current(drag.bone, over.ang);
}
