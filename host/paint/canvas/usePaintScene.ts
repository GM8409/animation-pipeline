// 绘画台画布的"画什么"（P1 ⑦：从 PaintCanvas.tsx 切出，那边只留 refs + JSX）。
//
// 每帧的顺序与 draw 的 `paint()` 同序；浮层预览（骨拖 / 改盒 / 拖点 / 组变换 / 框选）
// 只在画的时候叠加，不进 frame、不进 hash。
import { useEffect } from 'react';
import { measureFig } from '../../../runtime/interpreters/fig.ts';
import { fitOf, withAng } from './paint-geom.ts';
import { exposeFit, exposePartFinder, exposePointsReader, exposeView } from './paint-test-hook.ts';
import { testPartCenterOf, testPartPointsOf } from './paint-test-part.ts';
import { withBox, withPoints } from './paint-canvas-geom.ts';
import { movedProto } from './paint-canvas-move.ts';
import { drawPaintScene } from './paint-canvas-scene.ts';
import type { usePaintCreate } from './paint-canvas-create.ts';
import type { usePaintMarquee } from '../hooks/usePaintMarquee.ts';
import type { usePaintMoveDrag } from '../hooks/usePaintMoveDrag.ts';
import type { usePaintRotate } from '../hooks/usePaintRotate.ts';
import type { usePaintScales } from '../hooks/usePaintScales.ts';
import type { usePaintRig } from '../hooks/usePaintRig.ts';
import type { CanvasIo, DragRefs } from './canvas-pointer-ctx.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';

export interface PointerViews {
  readonly create: ReturnType<typeof usePaintCreate>;
  readonly rig: ReturnType<typeof usePaintRig>;
  readonly rotate: ReturnType<typeof usePaintRotate>;
  readonly scales: ReturnType<typeof usePaintScales>;
  readonly dragMove: ReturnType<typeof usePaintMoveDrag>;
  readonly marquee: ReturnType<typeof usePaintMarquee>;
  readonly superHotRef: DragRefs['superHotRef'];
  readonly bindHotRef: DragRefs['bindHotRef'];
  readonly fieldCursorRef: DragRefs['fieldCursorRef'];
  readonly weightAtRef: DragRefs['weightAtRef'];
  readonly overrideRef: DragRefs['overrideRef'];
  readonly resizeRef: DragRefs['resizeRef'];
  readonly pointPreviewRef: DragRefs['pointPreviewRef'];
}

export type PaintSceneIo = Pick<
  PaintCanvasProps,
  | 'proto' | 'width' | 'height' | 'scaleRef' | 'bone' | 'selBones' | 'part' | 'parts' | 'showBones'
  | 'objectMode' | 'boneEdit' | 'weight' | 'tree' | 'poseMode' | 'pose' | 'edit' | 'editSub' | 'point'
  | 'point2' | 'edges' | 'faces' | 'createTool' | 'showGrid' | 'showAxes' | 'superPick' | 'refView'
  | 'previewPart' | 'addMode' | 'bindPickMode' | 'fieldOn' | 'fieldR' | 'solid'
> & {
  readonly version: number;
  readonly io: CanvasIo;
  readonly pointer: PointerViews;
};

export function usePaintScene(v: PaintSceneIo): void {
  const { proto, width, height, scaleRef, bone, selBones = [], part, parts = [], showBones,
    objectMode = false, boneEdit = false, weight = null, tree = [], poseMode = false, pose = {},
    edit = false, editSub = 'point', point = null, point2 = null, edges = null, faces = [],
    createTool, showGrid = true, showAxes = true, superPick = false, refView = null, previewPart = null,
    addMode = null, bindPickMode = null, fieldOn = false, fieldR = 14, solid = false, version, io, pointer } = v;
  const { canvasRef: ref, viewRef, fitRef, sticksRef, partsRef, repaint } = io;
  const { create, rig, rotate, scales, dragMove, marquee, superHotRef, bindHotRef, weightAtRef, overrideRef, resizeRef, pointPreviewRef } = pointer;

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const ctx = el.getContext('2d');
    if (ctx === null) return;
    const rect = el.getBoundingClientRect();
    const w = rect.width > 10 ? Math.round(rect.width) : width;
    const h = rect.height > 10 ? Math.round(rect.height) : height;
    // 后备缓冲 = CSS px × dpr，绘制坐标仍按 CSS px（ctx.scale 交给 dpr），高分屏不再糊。
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    exposeFit(fit); // 只给实测脚本：按局部坐标点画布，见 paint-test-hook.ts
    exposePartFinder(testPartCenterOf(view));
    exposePointsReader(testPartPointsOf(view));
    const cam = viewRef.current ?? fit; if (scaleRef !== undefined) scaleRef.current = cam.scale; // M3-08：方向键步长按屏幕像素折算
    exposeView(cam);
    // 底色 / 实例 / 骨 / 叠加层都在 scene 里按 draw 的 `paint()` 同序画。
    const drawn = drawPaintScene({
      ctx, view, pose, width: w, height: h, cam, showGrid, showAxes, showBones, objectMode,
      edit, editSub, createTool, part, parts, point, point2, edges, faces, bone, selBones,
      boneEdit, poseMode, weight, tree, restPoint: weightAtRef.current,
      superPick, bindPickMode, fieldOn, fieldR, solid,
      fieldCursor: pointer.fieldCursorRef.current,
      superHot: superHotRef.current, bindHot: bindHotRef.current, marquee: marquee.marqueeRef.current,
      previewPart,
      refView,
      createPreview: (context, viewport) => create.preview(context, viewport),
    });
    sticksRef.current = drawn.sticks;
    partsRef.current = drawn.boxes;
  }, [proto, width, height, bone, selBones, part, parts, showBones, objectMode, edit, editSub, point, point2, edges, faces, version, addMode, showGrid, showAxes, createTool, pose, boneEdit, weight, tree, superPick, bindPickMode, scaleRef, refView, repaint]);
}
