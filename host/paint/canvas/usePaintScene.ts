// 绘画台画布的"画什么"（P1 ⑦：从 PaintCanvas.tsx 切出，那边只留 refs + JSX）。
//
// 每帧的顺序与 draw 的 `paint()` 同序；浮层预览（骨拖 / 改盒 / 拖点 / 组变换 / 框选）
// 只在画的时候叠加，不进 frame、不进 hash。
import { useEffect, useRef } from 'react';
import { fitOf, withAng } from './paint-geom.ts';
import type { Fit } from './paint-geom.ts';
import { fitBoxOf } from './paint-fit-scope.ts';
import { paintTestHooks } from './paint-test-hook.ts';
import { testPartCenterOf, testPartPointsOf } from './paint-test-part.ts';
import { withBox, withPoints } from './paint-canvas-geom.ts';
import { movedProto } from './paint-canvas-move.ts';
import { drawPaintScene } from './paint-canvas-scene.ts';
import type { TextureResolver } from '../../components/canvas/raster2d.ts';
import type { usePaintCreate } from './paint-canvas-create.ts';
import type { usePaintMarquee } from '../hooks/usePaintMarquee.ts';
import type { usePaintMoveDrag } from '../hooks/usePaintMoveDrag.ts';
import type { usePaintRotate } from '../hooks/usePaintRotate.ts';
import type { usePaintScales } from '../hooks/usePaintScales.ts';
import type { usePaintRig } from '../hooks/usePaintRig.ts';
import type { CanvasIo, DragRefs } from './canvas-pointer-ctx.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';
import { defaultPaintLayerIdOf, paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';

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
  readonly eraseCursorRef: DragRefs['eraseCursorRef'];
  readonly weightAtRef: DragRefs['weightAtRef'];
  readonly overrideRef: DragRefs['overrideRef'];
  readonly resizeRef: DragRefs['resizeRef'];
  readonly pointPreviewRef: DragRefs['pointPreviewRef'];
  readonly posePreviewRef: DragRefs['posePreviewRef'];
  readonly refDragRef: DragRefs['refDragRef'];
}

export type PaintSceneIo = Pick<
  PaintCanvasProps,
  | 'proto' | 'width' | 'height' | 'scaleRef' | 'sharedViewRef' | 'bone' | 'selBones' | 'part' | 'parts' | 'showBones'
  | 'objectMode' | 'boneEdit' | 'weight' | 'tree' | 'poseMode' | 'pose' | 'edit' | 'editSub' | 'point'
  | 'point2' | 'points' | 'edges' | 'faces' | 'createTool' | 'pendingId' | 'showGrid' | 'showAxes' | 'superPick' | 'refView'
  | 'previewPart' | 'addMode' | 'bindPickMode' | 'fieldOn' | 'fieldR' | 'solid' | 'showOthers' | 'layer' | 'eraseActive' | 'eraserWidth'
> & {
  readonly version: number;
  readonly io: CanvasIo;
  readonly pointer: PointerViews;
  /** 静息纹理位图解析器与加载版本（图片加载完后触发重绘）。 */
  readonly textureOf?: TextureResolver;
  readonly textureVersion?: number;
};

/** 只在「没有 fit」或画布尺寸变了时算一次视角（换素材由 paint-canvas-fit-switch 清 fitRef）。 */
function fitForFrame(
  fitRef: { current: Fit | null },
  fitKeyRef: { current: string | null },
  fitKey: string,
  visibleView: Parameters<typeof fitBoxOf>[0],
  livePose: Parameters<typeof fitBoxOf>[1],
  scope: Parameters<typeof fitBoxOf>[2],
  w: number,
  h: number,
): Fit {
  if (fitRef.current === null || fitKeyRef.current !== fitKey) {
    // 适配范围照 draw 的 `spaceBounds()`：对象 all / 编辑点线面 active / 编辑骨 tree / 骨架 bound。
    fitRef.current = fitOf(fitBoxOf(visibleView, livePose, scope), w, h);
    fitKeyRef.current = fitKey;
  }
  return fitRef.current;
}

/** 视角：draw 里 scale/cx/cy 是显式状态，只在「打开素材 / 点适配 / 进编辑」时改，从不跟内容包围盒自动重算。 */
export function usePaintScene(v: PaintSceneIo): void {
  const { proto, width, height, scaleRef, sharedViewRef, bone, selBones = [], part, parts = [], showBones,
    objectMode = false, boneEdit = false, weight = null, tree = [], poseMode = false, pose = {},
    edit = false, editSub = 'point', point = null, point2 = null, points = [], edges = null, faces = [],
    createTool, pendingId = null, showGrid = true, showAxes = true, superPick = false, refView = null, previewPart = null,
    addMode = null, bindPickMode = null, fieldOn = false, fieldR = 14, solid = false, showOthers = true, layer = null,
    eraseActive = false, eraserWidth, version, io, pointer, textureOf, textureVersion = 0 } = v;
  const { canvasRef: ref, viewRef, fitRef, sticksRef, partsRef, repaint } = io;
  const { create, rig, rotate, scales, dragMove, marquee, superHotRef, bindHotRef, weightAtRef, overrideRef, resizeRef, pointPreviewRef, posePreviewRef, refDragRef } = pointer;
  /** 上一次算 fit 的依据（素材 id + 画布 CSS 尺寸）；换了才重算，见下面那段注释。 */
  const fitKeyRef = useRef<string | null>(null);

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
    // 姿态拖动每帧只走本地替身：props.pose 由节流的同步 / 抬手提交更新，画布不必陪着整页重渲。
    const livePose = posePreviewRef.current ?? pose;
    const angled = over === null ? proto : over.proto !== undefined ? over.proto : withAng(proto, over.bone, over.ang ?? 0);
    const shaped = resize === null ? angled : withBox(angled, resize.part, resize.box);
    const dragged = moveDrag === null || !moveDrag.changed ? shaped : movedProto(shaped, moveDrag);
    const shapedView = pointPreview === null ? dragged : withPoints(dragged, pointPreview.part, pointPreview.points);
    // 组缩放 / 组旋转预览压在最上面：都已经是完整的 proto（含骨帧），不再和位移/拖点预览叠加。
    const view = rig.previewRef.current ?? scales.previewRef.current ?? rotate.previewRef.current ?? shapedView;
    // 「其他图层」关掉后只画当前层：绘制与命中都从过滤后的 parts 出（其它层既看不见也点不到）。
    const visibleView = !showOthers && layer !== null
      ? { ...view, parts: view.parts.filter((item) => (item.layer ?? defaultPaintLayerIdOf(view)) === paintLayerIdOf(view, layer)) }
      : view;
    // 视角：draw 里 scale/cx/cy 是显式状态，只在「打开素材 / 点适配 / 进编辑」时改，
    // **从不跟着内容包围盒自动重算**。这里原来每帧 `fitOf(measureFig(view))`，
    // 结果是每加一块部件整幅画就重新居中缩放一次——创建矩形时按旧 fit 记下的局部坐标，
    // 下一帧就被新 fit 搬走，框和图形对不上（2026-12-16 截图里的 96×53 空气框）。
    // 现在只在「没有 fit」或「画布尺寸变了」时算一次；换素材由 paint-canvas-fit-switch 清 fitRef。
    const fitKey = `${w}x${h}`;
    const fit = fitForFrame(fitRef, fitKeyRef, fitKey, visibleView, livePose, { edit, boneEdit, objectMode, bone, selBones, part }, w, h);
    paintTestHooks.exposeFit(fit); // 只给实测脚本：按局部坐标点画布，见 paint-test-hook.ts
    paintTestHooks.exposePartFinder(testPartCenterOf(visibleView));
    paintTestHooks.exposePointsReader(testPartPointsOf(visibleView));
    paintTestHooks.exposeCreatePoints(null); // 本帧没画待定件顶点就清掉，别留上一帧的旧值
    const cam = viewRef.current ?? fit; if (scaleRef !== undefined) scaleRef.current = cam.scale; // M3-08：方向键步长按屏幕像素折算
    if (sharedViewRef !== undefined) sharedViewRef.current = { cam, width: w, height: h };
    paintTestHooks.exposeView(cam);
    // 底色 / 实例 / 骨 / 叠加层都在 scene 里按 draw 的 `paint()` 同序画。
    const drawn = drawPaintScene({
      ctx, view: visibleView, pose: livePose, width: w, height: h, cam, showGrid, showAxes, showBones, objectMode,
      edit, editSub, createTool, pendingId, part, parts, point, point2, points, edges, faces, bone, selBones,
      boneEdit, poseMode, weight, tree, restPoint: weightAtRef.current,
      superPick, bindPickMode, fieldOn, fieldR, solid,
      eraseActive, eraserWidth,
      fieldCursor: pointer.fieldCursorRef.current,
      eraserCursor: pointer.eraseCursorRef.current,
      superHot: superHotRef.current, bindHot: bindHotRef.current, marquee: marquee.marqueeRef.current,
      previewPart,
      refView,
      refDrag: refDragRef.current,
      textureOf,
      onCreatePoints: (pts) => paintTestHooks.exposeCreatePoints(pts),
      onEditView: (view) => paintTestHooks.exposeEditView(view),
      onFieldView: (view) => paintTestHooks.exposeFieldView(view),
      createPreview: (context, viewport) => create.preview(context, viewport),
    });
    sticksRef.current = drawn.sticks;
    partsRef.current = drawn.boxes;
    paintTestHooks.exposeBones(drawn.sticks); // 只给实测脚本：骨段世界坐标（骨探测按它映射到画布像素）
  }, [proto, width, height, bone, selBones, part, parts, showBones, objectMode, edit, editSub, point, point2, points, edges, faces, version, addMode, showGrid, showAxes, createTool, pendingId, pose, boneEdit, weight, tree, superPick, bindPickMode, fieldOn, fieldR, solid, showOthers, layer, scaleRef, refView, eraseActive, eraserWidth, repaint, textureOf, textureVersion]);
}
