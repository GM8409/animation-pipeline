// 画布指针 · 按下（从 `canvas-pointer-handlers.ts` 按阶段拆出）。
// 顺序就是 draw 的优先级：右键换选 → 中键平移 → 参考图 → 手绘 / 橡皮 → 引力场 → 拾取 → 通用分派。
import type { CanvasPointerEv as Ev, PointerCtx } from './canvas-pointer-ctx.ts';
import { cursorOf } from './canvas-pointer-ctx.ts';
import { hitBone } from './paint-geom.ts';
import { hitBoneJoint } from './paint-bone-hit.ts';
import { inBox } from './paint-canvas-geom.ts';
import { canvasPointerDown, hiddenPart, lockedPart } from './paint-canvas-down.ts';
import { brushStart } from './paint-canvas-brush.ts';
import { pixelOf } from './paint-canvas-field.ts';
import { superHitOf } from './paint-super-pick.ts';
import { calClickIn } from './paint-ref.ts';
import { rigObbOf, rigScopeOf } from './paint-rig.ts';

export function canvasDown(ctx: PointerCtx, event: Ev): void {
  const { props, io, refs, localOf } = ctx;
  const { width, height, brushActive = false, eraseActive = false, fieldOn = false, refView = null } = props;
  const { canvasRef: ref, viewRef, fitRef } = io;
  const { overrideRef, eraseCursorRef } = refs;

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
  const point = localOf(event);
  const fit = fitRef.current;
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
  if (brushActive) {
    refs.brushRef.current = brushStart(point, props.onBrushStroke);
    event.currentTarget.setPointerCapture(event.pointerId);
    return;
  }
  if (eraseActive) {
    refs.eraseRef.current = point;
    const preview = props.onErase?.(point, false);
    if (preview !== undefined) overrideRef.current = preview === null ? null : { bone: '', proto: preview };
    io.repaint();
    event.currentTarget.setPointerCapture(event.pointerId);
    return;
  }
  if (props.edit && fieldOn && ctx.editing.field.begin(fieldPx ?? point)) {
    event.currentTarget.setPointerCapture(event.pointerId);
    return;
  }
  // 迁入实例（M3-04）：只拾取部件；点空处传空串，由调用方给原因并留在拾取态。
  if (props.pullMode) {
    props.onPullPart?.(superHitOf(point, props.proto, io.sticksRef.current, io.partsRef.current, (viewRef.current ?? fit).scale).part ?? '');
    return;
  }
  if (props.superPick) {
    // 超级选择只做拾取：骨优先；部件按底层→顶层找第一个命中的，点透上层。
    const hot = superHitOf(point, props.proto, io.sticksRef.current, io.partsRef.current, (viewRef.current ?? fit).scale);
    const onPick = props.onPick ?? (() => undefined);
    const onPickPart = props.onPickPart ?? (() => undefined);
    if (hot.bone !== null) onPick(hot.bone, event.shiftKey);
    else if (hot.part !== null) onPickPart(hot.part, event.shiftKey);
    else return;
    if (!event.shiftKey) props.onSuperPick?.(false);
    return;
  }
  delegateDown(ctx, event, point, fieldPx);
}

/** 把通用按下分派交给 `paint-canvas-down`：参数名与旧调用完全一致。 */
function delegateDown(ctx: PointerCtx, event: Ev, point: { x: number; y: number }, fieldPx: { x: number; y: number } | null): void {
  const { props, io, refs, editing } = ctx;
  const { proto, parts = [], edit = false, editSub = 'point', addMode = null, weight = null, showBones, boneEdit = false,
    poseMode = false, bindPick = false, objectMode = false, selBones = [], facePick = null, createTool,
    onPick = () => undefined, onPickPart = () => undefined, onPickPoint, onPickSecond, onPickPoints, onPickEdges,
    onPickFaces, onAddPoint, onPickEdge, onPickFace, onPickFaceSplit, onInsertPoint, onPickParts = () => undefined,
    onPoseBegin, bindPickMode = null, onBindBone, onBindPart, onBindCancel } = props;
  const { viewRef, fitRef, sticksRef, partsRef, spaceRef } = io;
  const { marqueeRef, dragMove, rotate, scales, rig, create } = editing;
  const { weightAtRef, weightDragRef, panRef, dragRef, poseDragRef, pointDragRef, resizeRef, ikRef, ikOnRef, poseRef } = refs;
  const fit = fitRef.current;
  if (fit === null) return;
  canvasPointerDown({
    event, point, cam: viewRef.current ?? fit, proto, part: props.part ?? null, parts, multi: parts.length > 1,
    space: spaceRef.current, showBones, boneEdit, poseMode, bindPick, edit, editSub, addMode, weight,
    weightAtRef, weightDragRef, sticks: sticksRef.current, boxes: partsRef.current, panRef, dragRef,
    poseDragRef, pointDragRef, resizeRef, moveRef: dragMove.moveRef, rotateRef: rotate.dragRef,
    scaleRef: scales.dragRef, marqueeRef, ikRef, ikOnRef, poseRef, onPoseBegin,
    createDown: (next, tolerance) => create.down(next, tolerance),
    capture: () => event.currentTarget.setPointerCapture(event.pointerId),
    bindPickMode, onBindBone, onBindPart, onBindCancel, onPick,
    rigObb: objectMode && parts.length === 0 ? rigObbOf(proto, rigScopeOf(proto, selBones)) : null,
    selBones,
    onStartRig: (mode, point0, obb, handle, scope) => rig.start(proto, scope, mode, point0, obb, handle),
    onPickPart, onPickParts, onPickPoint, onPickSecond, onPickPoints, onPickEdges, onPickFaces, onAddPoint,
    onPickEdge, onPickFace, facePick, onPickFaceSplit, onInsertPoint,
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
      if (!selBones.includes(id)) onPick?.(id, false);
      return;
    }
  }
  const hit = [...io.partsRef.current].reverse().find(
    (item) => !lockedPart(props.proto, item.id) && !hiddenPart(props.proto, item.id) && inBox(point, item.box),
  );
  if (hit !== undefined && !parts.includes(hit.id)) onPickPart?.(hit.id);
}