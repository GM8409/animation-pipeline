// B8e / B8g · 绘画台的画布：只画**一份素材的静息态**，没有时间轴、没有实例、没有入场
//
// 与 `app/CanvasArea.tsx` 的边界：那边编排，这边只画一份 proto + 一根骨；共用 runtime 口径，不共壳。
// 只有编辑·骨架能拖骨改静息角；视图只活在会话里（缩放 / 平移 / 双击适配）。
import { useEffect, useRef, useState } from 'react';
import { measureFig } from '../../../runtime/interpreters/fig.ts';
import type { Box } from '../../../contract/types.ts';
import type { Stick } from '../../../runtime/bones.ts';
import { panBy } from '../../app/canvas/view.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import { angleAt, fitOf, partHandlesOf, withAng } from './paint-geom.ts';
import type { Fit } from './paint-geom.ts';
import { hitBoneJoint, parentWorldAng } from './paint-bone-hit.ts';
import { addHitOf } from '../ops/paint-add.ts';
import { poseAfterDrag, solvePoseTo } from '../ops/paint-pose.ts';
import { canvasDoubleClick } from './paint-canvas-draw.ts';
import { canvasPointerDown, hiddenPart, lockedPart } from './paint-canvas-down.ts';
import { brushExtend, brushFinish, brushStart } from './paint-canvas-brush.ts';
import { pixelOf, usePaintFieldDrag } from './paint-canvas-field.ts';
import { useCanvasFocus } from './paint-canvas-focus.ts';
import type { BrushDrag } from './paint-canvas-brush.ts';
import { drawPaintScene } from './paint-canvas-scene.ts';
import { calClickIn } from './paint-ref.ts';
import { superHitOf } from './paint-super-pick.ts';
import type { SuperHot } from './paint-super-pick.ts';
import { usePaintRig } from '../hooks/usePaintRig.ts';
import { rigObbOf, rigScopeOf } from './paint-rig.ts';
import { PaintCanvasSurface } from './PaintCanvasSurface.tsx';
import { hitEdge, hitFace, hitPoint, movedPoint } from './paint-points.ts';
import { usePaintCreate } from './paint-canvas-create.ts';
import { hitHandle, inBox, round1, withBox, withPoints } from './paint-canvas-geom.ts';
import { eventLocalOf, movedProto } from './paint-canvas-move.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';
import { useCanvasVersion } from './paint-canvas-size.ts';
import { useCanvasZoom } from './paint-canvas-zoom.ts';
import { useSpacePan } from '../hooks/useSpacePan.ts';
import { usePaintMarquee } from '../hooks/usePaintMarquee.ts';
import { usePaintMoveDrag } from '../hooks/usePaintMoveDrag.ts';
import { usePaintRotate } from '../hooks/usePaintRotate.ts';
import { usePaintScales } from '../hooks/usePaintScales.ts';
export function PaintCanvas({ proto, width, height, scaleRef, bone, selBones = [], part, parts = [], showBones, objectMode = false, boneEdit = false, weight = null, tree = [], poseMode = false, pose = {}, ik = null, ikOn = true, bindPick = false, superPick = false, onSuperPick = () => undefined, pullMode = false, onPullPart = () => undefined, edit = false, editSub = 'point', addMode = null, point = null, point2 = null, edges = null, faces = [], facePick = null, createTool, createOpts = {}, showGrid = true, showAxes = true, fitKey = 0, focus = null, finishKey = 0, cancelKey = 0, onPick, onAng, onPose, onPoseBegin = () => undefined, onPickPart, onPickParts = () => undefined, onPickPoint, onPickSecond, onAddPoint, onPickEdge, onPickFace, onPickFaceSplit, brushActive = false, onBrushStroke, eraseActive = false, onErase, fieldOn = false, fieldR = 14, onFieldPoints, previewPart = null, refView = null, onPoints, onInsertPoint, onBox, onBoxes = () => undefined, onRotates = () => undefined, onScales = () => undefined, onRigs = () => undefined, onDraftPart, onDraftBone, onBoneDraft, onBindPart = () => undefined }: PaintCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const field = usePaintFieldDrag({
    proto,
    part,
    on: fieldOn && edit,
    radius: fieldR,
    canvas: () => (ref.current === null ? null : { width: ref.current.width, height: ref.current.height }),
    fit: () => viewRef.current ?? fitRef.current,
    onCommit: (id, points) => onFieldPoints?.(id, points),
  });
  const fieldPx = (event: { readonly clientX: number; readonly clientY: number }) => pixelOf(ref.current, event);
  const [cursor, setCursor] = useState('grab');
  const overrideRef = useRef<{ bone: string; ang: number } | null>(null);
  const superHotRef = useRef<SuperHot | null>(null);
  const brushRef = useRef<BrushDrag | null>(null); // 手绘一笔进行中（原型局部）
  const eraseRef = useRef<{ x: number; y: number } | null>(null); // 橡皮拖动：最后一个点，抬手收尾
  const dragRef = useRef<{ bone: string; joint: { x: number; y: number } } | null>(null);
  /** 姿态拖拽：起点角与起始增量；只改临时 pose，抬手不写盘。 */
  const poseDragRef = useRef<{ bone: string; joint: { x: number; y: number }; a0: number; p0: number; ik: boolean } | null>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  /** 归点笔刷：按下后锁在这一笔，拖动只改临时权重表，抬手一次提交。 */
  const weightDragRef = useRef(false);
  const weightAtRef = useRef<{ x: number; y: number } | null>(null);
  const resizeRef = useRef<{ part: string; index: number; box: Box; changed: boolean } | null>(null); // 拖角预览，抬 pointer 才落盘
  const pointPreviewRef = useRef<{ part: string; points: readonly (readonly [number, number])[] } | null>(null); // 拖点预览
  const pointDragRef = useRef<{ part: string; index: number; start: { x: number; y: number }; points0: readonly (readonly [number, number])[]; changed: boolean } | null>(null);
  const viewRef = useRef<Viewport | null>(null); // null = 用「适配素材」那份；缩放/平移过就换自己的
  const fitRef = useRef<Fit | null>(null);
  const sticksRef = useRef<readonly Stick[]>([]);
  const partsRef = useRef<readonly { readonly id: string; readonly box: Box }[]>([]);
  const angRef = useRef(onAng);
  angRef.current = onAng;
  const onPoseRef = useRef(onPose);
  onPoseRef.current = onPose;
  const onBindRef = useRef(onBindPart);
  onBindRef.current = onBindPart;
  const poseRef = useRef(pose);
  poseRef.current = pose;
  const ikRef = useRef(ik);
  ikRef.current = ik;
  const ikOnRef = useRef(ikOn);
  ikOnRef.current = ikOn;
  const boxRef = useRef(onBox);
  boxRef.current = onBox;
  const [version, repaint] = useCanvasVersion(ref, fitKey, () => {
    viewRef.current = null;
  });
  useCanvasZoom(ref, fitRef, viewRef, edit, repaint);
  const { spaceRef, space } = useSpacePan();
  useCanvasFocus(ref, viewRef, focus, repaint);  const marquee = usePaintMarquee(partsRef, onPickParts, repaint);
  const marqueeRef = marquee.marqueeRef;
  const dragMove = usePaintMoveDrag(repaint);
  const rotate = usePaintRotate(repaint);
  const scales = usePaintScales(repaint);
  const rig = usePaintRig(repaint);
  const create = usePaintCreate({ proto, bone, createTool, createOpts, onDraftPart, onDraftBone, onBoneDraft, finishKey, cancelKey, repaint });
  useEffect(() => {
    setCursor(superPick || pullMode ? 'crosshair' : space || addMode === null ? 'grab' : 'crosshair');
    if (!superPick) superHotRef.current = null;
  }, [space, addMode, superPick, pullMode]);
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const ctx = el.getContext('2d');
    if (ctx === null) return;
    const rect = el.getBoundingClientRect();
    const w = rect.width > 10 ? Math.round(rect.width) : width;
    const h = rect.height > 10 ? Math.round(rect.height) : height;
    el.width = w;
    el.height = h;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const over = overrideRef.current;
    const resize = resizeRef.current;
    const moveDrag = dragMove.moveRef.current;
    const pointPreview = pointPreviewRef.current;
    const angled = over === null ? proto : withAng(proto, over.bone, over.ang);
    const shaped = resize === null ? angled : withBox(angled, resize.part, resize.box);
    const dragged = moveDrag === null || !moveDrag.changed ? shaped : movedProto(shaped, moveDrag);
    const shapedView = pointPreview === null ? dragged : withPoints(dragged, pointPreview.part, pointPreview.points);
    // 组缩放 / 组旋转预览压在最上面：都已经是完整的 proto（含骨帧），不再和位移/拖点预览叠加。
    const view = rig.previewRef.current ?? scales.previewRef.current ?? rotate.previewRef.current ?? shapedView;
    const box = measureFig(view, {});
    const fit = fitOf(box, w, h); fitRef.current = fit;
    const cam = viewRef.current ?? fit; if (scaleRef !== undefined) scaleRef.current = cam.scale; // M3-08：方向键步长按屏幕像素折算
    // 底色 / 实例 / 骨 / 叠加层都在 scene 里按 draw 的 `paint()` 同序画。
    const drawn = drawPaintScene({
      ctx, view, pose, width: w, height: h, cam, showGrid, showAxes, showBones, objectMode,
      edit, editSub, createTool, part, parts, point, point2, edges, faces, bone, selBones,
      boneEdit, poseMode, weight, tree, restPoint: weightAtRef.current,
      superPick, superHot: superHotRef.current, marquee: marqueeRef.current,
      previewPart,
      refView,
      createPreview: (context, viewport) => create.preview(context, viewport),
    });
    sticksRef.current = drawn.sticks;
    partsRef.current = drawn.boxes;
  }, [proto, width, height, bone, selBones, part, parts, showBones, objectMode, edit, editSub, point, point2, edges, faces, version, addMode, showGrid, showAxes, createTool, pose, boneEdit, weight, tree, superPick, scaleRef, refView]);
  /** 指针 → 素材局部坐标（画布被 CSS 缩放过，`offsetX` 是 CSS 像素，要先换算）。 */
  const localOf = (event: { readonly clientX: number; readonly clientY: number }): { x: number; y: number } | null => eventLocalOf(ref.current, viewRef.current ?? fitRef.current, event);

  const down = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    // 右键只开对象菜单，不参与选择 / 拖动；否则按下即清空选择，菜单拿不到选中集。
    if (event.button === 2) return;
    // 首次按下就把"适配"冻住：拖动 / 缩放时视图不能跟着内容重新 fit。
    if (viewRef.current === null && fitRef.current !== null) viewRef.current = fitRef.current;
    const point = localOf(event); const fit = fitRef.current;
    if (point === null || fit === null) return;
    if (refView !== null && calClickIn(refView, viewRef.current ?? fit, { width: ref.current?.width ?? width, height: ref.current?.height ?? height }, point)) return;
    if (brushActive) { brushRef.current = brushStart(point, onBrushStroke); event.currentTarget.setPointerCapture(event.pointerId); return; }
    if (eraseActive) { eraseRef.current = point; onErase?.(point, false); event.currentTarget.setPointerCapture(event.pointerId); return; }
    if (edit && field.begin(fieldPx(event) ?? point)) { event.currentTarget.setPointerCapture(event.pointerId); return; }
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
      event,
      point,
      cam: viewRef.current ?? fit,
      proto,
      part,
      parts,
      multi: parts.length > 1,
      space: spaceRef.current,
      showBones,
      boneEdit,
      poseMode,
      bindPick,
      edit,
      editSub,
      addMode,
      weight,
      weightAtRef,
      weightDragRef,
      sticks: sticksRef.current,
      boxes: partsRef.current,
      panRef,
      dragRef,
      poseDragRef,
      pointDragRef,
      resizeRef,
      moveRef: dragMove.moveRef,
      rotateRef: rotate.dragRef,
      scaleRef: scales.dragRef,
      marqueeRef,      ikRef,
      ikOnRef,
      poseRef,
      onPoseBegin,
      createDown: (next, tolerance) => create.down(next, tolerance),
      capture: () => event.currentTarget.setPointerCapture(event.pointerId),
      onBind: (id) => onBindRef.current(id),
      onPick,
      rigObb: objectMode && parts.length === 0 ? rigObbOf(proto, rigScopeOf(proto, selBones)) : null,
      selBones,
      onStartRig: (mode, point0, obb, handle, scope) => rig.start(proto, scope, mode, point0, obb, handle),
      onPickPart,
      onPickParts,
      onPickPoint,
      onPickSecond,
      onAddPoint,
      onPickEdge,
      onPickFace,
      facePick,
      onPickFaceSplit,
      onInsertPoint,
    });
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (brushRef.current !== null) { const point = localOf(event); if (point !== null) brushRef.current = brushExtend(brushRef.current, point, onBrushStroke); return; }
    if (eraseRef.current !== null) { const point = localOf(event); if (point !== null) { eraseRef.current = point; onErase?.(point, false); } return; }
    if (createTool !== null) {
      const point = localOf(event);
      const cam = viewRef.current ?? fitRef.current;
      if (point !== null && cam !== null && create.move(point, 9 / cam.scale)) return;
    }
    const point = localOf(event);
    if (superPick && point !== null) {
      const cam = viewRef.current ?? fitRef.current;
      if (cam === null) return;
      const hot = superHitOf(point, proto, sticksRef.current, partsRef.current, cam.scale);
      superHotRef.current = hot;
      setCursor(hot.part !== null || hot.bone !== null ? 'pointer' : 'crosshair');
      repaint();
      return;
    }
    if (weight?.active && point !== null) {
      weightAtRef.current = point;
      if (weightDragRef.current) {
        weight.drag(point, event.altKey);
        repaint();
        return;
      }
      repaint();
    }
    const pan = panRef.current;
    if (point !== null && marquee.move(point, (viewRef.current ?? fitRef.current)?.scale ?? 1)) return;
    if (point !== null && rig.move(point)) return;
    if (point !== null && scales.move(point)) return;
    if (point !== null && rotate.move(point)) return;
    const drop = point !== null && dragMove.move(point, (viewRef.current ?? fitRef.current)?.scale ?? 1);
    if (drop) return;
    if (pan !== null) {
      const el = ref.current;
      const fit = fitRef.current;
      if (el === null || fit === null) return;
      const rect = el.getBoundingClientRect();
      const dx = ((event.clientX - pan.x) * el.width) / rect.width;
      const dy = ((event.clientY - pan.y) * el.height) / rect.height;
      viewRef.current = panBy(viewRef.current ?? fit, dx, dy);
      panRef.current = { x: event.clientX, y: event.clientY };
      repaint();
      return;
    }
    const drag = dragRef.current;
    const resize = resizeRef.current;
    const poseDrag = poseDragRef.current;
    if (poseDrag !== null) {
      if (point === null) return;
      if (poseDrag.ik && ikRef.current !== null) {
        const next = solvePoseTo(proto, poseRef.current, ikRef.current, point);
        onPoseRef.current(poseDrag.bone, next);
        return;
      }
      const next = poseAfterDrag(poseDrag.p0, poseDrag.a0, angleAt(poseDrag.joint, point));
      onPoseRef.current(poseDrag.bone, { ...poseRef.current, [poseDrag.bone]: next });
      return;
    }
    const fieldPoints = field.move(fieldPx(event));
    if (fieldPoints !== null) { if (part !== null) pointPreviewRef.current = { part, points: fieldPoints }; repaint(); return; }
    const pointDrag = pointDragRef.current;
    if (pointDrag !== null) {
      if (point === null) return;
      const handles = partHandlesOf(proto, pointDrag.part);
      if (handles === null) return;
      const from = handles.toLocal(pointDrag.start);
      const to = handles.toLocal(point);
      const points = movedPoint(pointDrag.points0, pointDrag.index, to.x - from.x, to.y - from.y);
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
        setCursor(addMode !== null ? 'crosshair' : over ? 'pointer' : 'default');
        return;
      }
      // 只在没拖的时候换光标：拖到一半光标跳来跳去会让人以为抓丢了。
      const cam = viewRef.current ?? fitRef.current;
      if (cam === null) return;
      const handles = part !== null && !showBones ? partHandlesOf(proto, part) : null;
      const onCorner = handles !== null && point !== null && hitHandle([...handles.corners, ...handles.sides], point, 12 / cam.scale) >= 0;
      setCursor(showBones ? 'crosshair' : createTool !== null ? 'crosshair' : onCorner ? 'nwse-resize' : 'grab');
      return;
    }
    if (point === null) return;
    const ang = round1(angleAt(drag.joint, point) - parentWorldAng(proto, drag.bone));
    overrideRef.current = { bone: drag.bone, ang };
    repaint();
  };
  const up = (): void => {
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
  };

  return (
    <PaintCanvasSurface
      canvasRef={ref}
      cursor={cursor}
      onDown={down}
      onMove={move}
      onUp={up}
      onLeave={() => {
        if (weight?.active) { weightAtRef.current = null; repaint(); }
        if (superPick) { superHotRef.current = null; repaint(); }
      }}
      onDoubleClick={(event) =>
        canvasDoubleClick(event, { createTool, finishCreate: () => create.finish(), edit, editSub, part, proto, cam: viewRef.current ?? fitRef.current, localOf, onInsertPoint })
      }
      onContextMenu={(event) => {
        if (createTool === 'line' || createTool === 'poly') {
          event.preventDefault();
          create.finish();
        }
      }}
    />
  );
}
