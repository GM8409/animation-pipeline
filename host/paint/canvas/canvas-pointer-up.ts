// 画布指针 · 抬手（从 `canvas-pointer-handlers.ts` 按阶段拆出）。
// 收尾顺序与旧实现一致：手绘/橡皮 → 引力场/平移/权重/创建 → 框选/组变换/拖盒 → 松手提交。
import type { PointerCtx, DragRefs } from './canvas-pointer-ctx.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';
import { brushFinish } from './paint-canvas-brush.ts';
import { editMarqueeHit } from './paint-edit-marquee.ts';
import { cancelEraseFrame } from './canvas-pointer-move.ts';
import { refPointerUp } from './canvas-pointer-ref.ts';

export function canvasUp(ctx: PointerCtx): void {
  const { props, io, refs, editing } = ctx;
  const { weight = null, createTool, onPoints, onBoxes = () => undefined, onRotates = () => undefined,
    onScales = () => undefined, onRigs = () => undefined, onErase, onBrushStroke } = props;
  const { repaint } = io;
  const { field, marquee, marqueeRef, dragMove, rotate, scales, rig, create } = editing;
  const { brushRef, eraseRef, panRef, weightDragRef, overrideRef } = refs;

  if (refPointerUp(ctx)) return;
  cancelEraseFrame(refs);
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
  if (field.end() !== null) { refs.pointPreviewRef.current = null; repaint(); return; }
  panRef.current = null;
  if (weightDragRef.current) {
    weightDragRef.current = false;
    weight?.release();
    repaint();
    return;
  }
  if (createTool !== null && create.up()) { repaint(); return; }
  if (marqueeRef.current !== null) {
    if (props.edit) {
      const box = marqueeRef.current;
      marqueeRef.current = null;
      finishEditMarquee(props, box);
      repaint();
      return;
    }
    marquee.finish();
    return;
  }
  const rigEdit = rig.finish();
  if (rigEdit !== null) { onRigs(rigEdit.scope, rigEdit.sim); repaint(); return; }
  const scaleEdits = scales.finish();
  if (scaleEdits !== null) { onScales(scaleEdits); repaint(); return; }
  const rotateEdits = rotate.finish();
  if (rotateEdits !== null) { onRotates(rotateEdits); repaint(); return; }
  if (dragMove.finish(onBoxes)) return;
  finishDragState(ctx, onPoints, refs.boxRef);
}

function finishEditMarquee(props: PaintCanvasProps, box: NonNullable<PointerCtx['editing']['marqueeRef']['current']>): void {
  if (!box.moved) return;
  const hit = editMarqueeHit(props.proto, props.part ?? null, props.editSub ?? 'point', box);
  if (props.editSub === 'edge') props.onPickEdges?.(hit.edges, box.add);
  else if (props.editSub === 'face') props.onPickFaces?.(hit.faces, box.add);
  else if (props.editSub !== 'bone') props.onPickPoints?.(hit.points, box.add);
}

function finishDragState(
  ctx: PointerCtx,
  onPoints: PaintCanvasProps['onPoints'],
  boxRef: DragRefs['boxRef'],
): void {
  const { refs, io } = ctx;
  const { dragRef, resizeRef, poseDragRef, posePreviewRef, poseSyncRef, pointDragRef, pointPreviewRef, overrideRef, angRef } = refs;
  const drag = dragRef.current;
  const over = overrideRef.current;
  const resize = resizeRef.current;
  const poseDrag = poseDragRef.current;
  const pointDrag = pointDragRef.current;
  const pointPreview = pointPreviewRef.current;
  const posePreview = posePreviewRef.current;
  dragRef.current = null;
  overrideRef.current = null;
  resizeRef.current = null;
  poseDragRef.current = null;
  posePreviewRef.current = null;
  poseSyncRef.current = 0;
  pointDragRef.current = null;
  pointPreviewRef.current = null;
  if (poseDrag !== null) {
    if (posePreview !== null) refs.onPoseRef.current(poseDrag.bone, posePreview);
    io.repaint();
    return;
  }
  if (pointDrag !== null) {
    if (pointDrag.changed && pointPreview !== null && pointPreview.part === pointDrag.part) onPoints?.(pointDrag.part, pointPreview.points);
    io.repaint();
    return;
  }
  if (resize !== null) { if (resize.changed) boxRef.current(resize.part, resize.box); io.repaint(); return; }
  if (drag !== null && over !== null && over.bone === drag.bone) {
    if (over.change !== undefined) refs.onBoneEditRef.current(drag.bone, over.change);
    else if (over.ang !== undefined) angRef.current(drag.bone, over.ang);
  }
}