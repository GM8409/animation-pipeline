// 画布的 down / move / up（P1 ⑦ 从 `PaintCanvas.tsx` 切出；move 再分两段以守住 80 行）。
//
// 顺序就是 draw 的优先级，别在拆段时打乱：手绘 / 橡皮 → 创建 → 超级选择 → 归点 → 框选 /
// 组变换 → 平移 → 姿态 / 字段 / 拖点 / 改盒 → 悬停光标 → 骨拖。
import type { PointerEvent as ReactPointerEvent } from 'react';
import { panBy } from '../../viewport.ts';
import { angleAt, partHandlesOf } from './paint-geom.ts';
import { hitHandle, inBox } from './paint-canvas-geom.ts';
import { dragOriginOf, dragTipOf } from '../../../runtime/interpreters/fig-struct.ts';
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
import { editMarqueeHit } from './paint-edit-marquee.ts';
import type { PointerCtx } from './canvas-pointer-ctx.ts';

type Ev = ReactPointerEvent<HTMLCanvasElement>;
const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;
/** 指针换算成画布 CSS px：橡皮光标圈用，和素材坐标 / 后备缓冲比例无关。 */
function cursorOf(el: HTMLCanvasElement | null, event: { readonly clientX: number; readonly clientY: number }): { readonly x: number; readonly y: number } | null {
  if (el === null) return null;
  const rect = el.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

export function canvasDown(ctx: PointerCtx, event: Ev): void {
  const { props, io, refs, editing, localOf } = ctx;
  const { proto, width, height, part = null, parts = [], edit = false, editSub = 'point', addMode = null,
    weight = null, showBones, boneEdit = false, poseMode = false, bindPick = false, objectMode = false,
    superPick = false, brushActive = false, eraseActive = false, fieldOn = false, refView = null,
    selBones = [], pullMode = false, facePick = null, createTool, onPick = () => undefined,
    onPickPart = () => undefined, onPullPart = () => undefined, onSuperPick = () => undefined,
    onPickPoint, onPickSecond, onPickPoints, onPickEdges, onPickFaces, onAddPoint, onPickEdge, onPickFace, onPickFaceSplit, onInsertPoint,
    onPickParts = () => undefined, onPoseBegin, bindPickMode = null, onBindBone, onBindPart, onBindCancel } = props;
  const { canvasRef: ref, viewRef, fitRef, sticksRef, partsRef, spaceRef } = io;
  const { field, marqueeRef, dragMove, rotate, scales, rig, create } = editing;
  const { weightAtRef, weightDragRef, panRef, dragRef, poseDragRef, pointDragRef, resizeRef, ikRef, ikOnRef, poseRef, onBindRef, eraseCursorRef, overrideRef } = refs;

  // 右键：普通对象态先按命中换选（draw `onContextMenu` 前半段），菜单开关交给 `onContextMenu`。
  // 绑定拾取的取消不在这儿做——状态先变 false，紧接着 contextmenu 会误开菜单。
  if (event.button === 2) {
    rightClickPick(ctx, event);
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
  if (eraseActive) {
    const cursor = cursorOf(ref.current, event);
    if (cursor !== null) eraseCursorRef.current = cursor;
  }
  if (brushActive) { refs.brushRef.current = brushStart(point, props.onBrushStroke); event.currentTarget.setPointerCapture(event.pointerId); return; }
  if (eraseActive) {
    refs.eraseRef.current = point;
    const preview = props.onErase?.(point, false);
    if (preview !== undefined) overrideRef.current = preview === null ? null : { bone: '', proto: preview };
    io.repaint();
    event.currentTarget.setPointerCapture(event.pointerId);
    return;
  }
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
    onPickPart, onPickParts, onPickPoint, onPickSecond, onPickPoints, onPickEdges, onPickFaces, onAddPoint, onPickEdge, onPickFace, facePick,
    onPickFaceSplit, onInsertPoint,
  });
}

/** 右键换选（draw `onContextMenu` 前半段）：只在普通对象态做。
 *  骨优先（关节优先、骨段次之）——叠在实例上也先选骨；没中再倒序找第一个未锁未隐藏且落在盒里的实例；
 *  已在选择集就不动；空白保持当前选择。拾取态（超级选择 / 迁入 / 拆面 / 绑定拾取）不抢，
 *  取消交给 `PaintStage` 的 `onContextMenu`。 */
function rightClickPick(ctx: PointerCtx, event: Ev): void {
  const { props, io, localOf } = ctx;
  const { objectMode, superPick, pullMode, facePick = null, bindPick, edit = false, boneEdit = false,
    poseMode = false, createTool = null, showBones, parts = [], selBones = [], onPickPart, onPick } = props;
  if (!objectMode || superPick || pullMode || facePick !== null || bindPick || edit || boneEdit || poseMode) return;
  if (createTool !== null) return;
  const cam = io.viewRef.current ?? io.fitRef.current;
  const point = cam === null ? null : localOf(event);
  if (cam === null || point === null) return;
  if (showBones) {
    const joint = hitBoneJoint(io.sticksRef.current, point, 10 / cam.scale);
    const id = joint !== null ? joint.id : hitBone(io.sticksRef.current, point, 7 / cam.scale);
    if (id !== null) {
      if (!selBones.includes(id)) onPick(id, false);
      return;
    }
  }
  const hit = [...io.partsRef.current].reverse().find(
    (item) => !lockedPart(props.proto, item.id) && !hiddenPart(props.proto, item.id) && inBox(point, item.box),
  );
  if (hit !== undefined && !parts.includes(hit.id)) onPickPart(hit.id);
}

/** 前半段：手绘 / 创建 / 拾取 / 框选 / 组变换 / 平移。返回 true = 这一下已被消费。 */
export function canvasMoveA(ctx: PointerCtx, event: Ev): boolean {
  const { props, io, refs, editing, localOf, setCursor } = ctx;
  const { proto, part = null, weight = null, superPick = false, createTool, edit = false, fieldOn = false, eraseActive = false } = props;
  const { viewRef, fitRef, sticksRef, partsRef, repaint } = io;
  const { marquee, dragMove, rotate, scales, rig, create } = editing;
  const { brushRef, eraseRef, eraseCursorRef } = refs;

  // 橡皮开着：光标圈跟着指针走（draw 的 drawBrushGhost），悬停和拖动都要重绘。
  if (eraseActive) {
    const cursor = cursorOf(io.canvasRef.current, event);
    if (cursor !== null) eraseCursorRef.current = cursor;
    // 拖动中先由下面的橡皮分支统一重绘（预览 proto 更新后一次画完），悬停才在这里重绘。
    if (refs.eraseRef.current === null) repaint();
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
  if (eraseRef.current !== null) {
    const point = localOf(event);
    if (point !== null) {
      eraseRef.current = point;
      const preview = props.onErase?.(point, false);
      if (preview !== undefined) refs.overrideRef.current = preview === null ? null : { bone: '', proto: preview };
    }
    repaint();
    return true;
  }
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
  if (drag.which === 'origin') {
    const next = dragOriginOf(proto, drag.bone, point.x, point.y);
    overrideRef.current = {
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
  overrideRef.current = {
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

export function canvasUp(ctx: PointerCtx): void {
  const { props, io, refs, editing } = ctx;
  const { weight = null, createTool, onPoints, onBoxes = () => undefined, onRotates = () => undefined,
    onScales = () => undefined, onRigs = () => undefined, onErase, onBrushStroke } = props;
  const { repaint } = io;
  const { field, marquee, marqueeRef, dragMove, rotate, scales, rig, create } = editing;
  const { brushRef, eraseRef, panRef, weightDragRef, dragRef, resizeRef, poseDragRef, pointDragRef, pointPreviewRef, overrideRef, angRef, boxRef } = refs;

  if (brushRef.current !== null) { brushRef.current = brushFinish(brushRef.current, onBrushStroke); return; }
  if (eraseRef.current !== null) {
    const last = eraseRef.current;
    eraseRef.current = null;
    onErase?.(last, true);
    // 预览已经在松手时提交：清掉本地替身，后续由已提交 proto / 草稿接管（失败回滚也会重绘）。
    overrideRef.current = null;
    repaint();
    return;
  }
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
    if (props.edit) {
      const box = marqueeRef.current;
      marqueeRef.current = null;
      if (box.moved) {
        const hit = editMarqueeHit(props.proto, props.part ?? null, props.editSub ?? 'point', box);
        if (props.editSub === 'edge') props.onPickEdges?.(hit.edges, box.add);
        else if (props.editSub === 'face') props.onPickFaces?.(hit.faces, box.add);
        else if (props.editSub !== 'bone') props.onPickPoints?.(hit.points, box.add);
      }
      repaint();
      return;
    }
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
  if (drag !== null && over !== null && over.bone === drag.bone) {
    if (over.change !== undefined) refs.onBoneEditRef.current(drag.bone, over.change);
    else if (over.ang !== undefined) angRef.current(drag.bone, over.ang);
  }
}
