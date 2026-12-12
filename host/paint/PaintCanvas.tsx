// B8e / B8g · 绘画台的画布：只画**一份素材的静息态**，没有时间轴、没有实例、没有入场
//
// 与 `app/CanvasArea.tsx` 的边界：那边是编排（帧 / 实例 / 三态 / 播放），这边是绘画台
// （一份 proto + 一根骨）。两页共用的是 `runtime/interpreters/fig.ts` 的口径，不是壳。
// 拖骨只改 `ang`（静息角）：姿态是剪辑侧 `pose:<骨>` 的事，绘画台写了就等于替剪辑做主。
// 视图只活在会话里（不落盘、不进 proto）：滚轮缩放、中键 / 空白拖平移、双击适配。
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { world } from '../../contract/types.ts';
import type { Raster } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { drawFig, figPartBoxes, measureFig } from '../../runtime/interpreters/fig.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import type { Box } from '../../contract/types.ts';
import { boneSticksOf } from '../../runtime/bones.ts';
import type { Stick } from '../../runtime/bones.ts';
import { contextRaster } from '../components/canvas/raster2d.ts';
import { panBy } from '../app/canvas/view.ts';
import type { Viewport } from '../app/canvas/view.ts';
import { angleAt, fitOf, hitBone, parentWorldAng, partHandlesOf, toLocal, withAng } from './paint-geom.ts';
import type { Fit } from './paint-geom.ts';
import { addHitOf } from './paint-add.ts';
import { drawBackdrop } from './backdrop.ts';
import { drawEdgePick, drawFacePick, drawHandles, drawPartBox, drawPoints, drawSticks } from './paint-overlay.ts';
import { hitEdge, hitFace, hitPoint, movedPoint } from './paint-points.ts';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from './paint-create.ts';
import type { CreateSource } from './paint-pending.ts';
import { usePaintCreate } from './paint-canvas-create.ts';
import { hitHandle, inBox, round1, withBox, withPoints } from './paint-canvas-geom.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import { useCanvasVersion } from './paint-canvas-size.ts';
import { useCanvasZoom } from './paint-canvas-zoom.ts';

/** 台面上只放 fig 素材（`Extract` 而不是 import `FigProto`：引擎私有类型不进 host）。 */
type FigProto = CanvasProto;

export interface PaintCanvasProps {
  readonly proto: FigProto;
  readonly width: number;
  readonly height: number;
  readonly bone: string | null;
  readonly part: string | null;
  readonly showBones: boolean;
  /** 编辑态：只对**选中部件**的显式点集给点把手；点一下选中、拖动预览，抬手落一次盘。 */
  readonly edit?: boolean;
  /** 编辑子态：点 / 边 / 面（draw 的编辑态是三选一的指针）。 */
  readonly editSub?: PaintEditSub;
  /** 加点工具：非空时左键 = 加点（面内 / 边中点 / 边自由点），不做选择。 */
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  /** 按住 Shift 点中的第二个点（连接两点用）；与 `point` 一起高亮。 */
  readonly point2?: number | null;
  /** 选中的边（可多条，闭合环 → 挖洞）与面（faces 下标）。 */
  readonly edges?: readonly (readonly [number, number])[] | null;
  readonly face?: number | null;
  /** 创建几何：矩形 / 圆形拖框；线 / 多边形逐点点击。 */
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  /** 显示 / 视图：网格与坐标轴是"人此刻怎么看"，只活在这一层。 */
  readonly showGrid?: boolean;
  readonly showAxes?: boolean;
  /** 加一 = 把画布打回"适配素材"（顶栏的「适配」）。 */
  readonly fitKey?: number;
  readonly onPick: (bone: string) => void;
  readonly onAng: (bone: string, ang: number) => void;
  /** 对象态点中一块部件（点空白 = null）。 */
  readonly onPickPart: (part: string | null) => void;
  /** 骨链完成：一次交出原型局部折点。 */
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  /** 骨链待定点数（0 = 没有待定链）。 */
  readonly onBoneDraft?: (count: number) => void;
  /** 加一 = 让创建坞的「完成」落链（骨链 / 待定实例共用这把钥匙）。 */
  readonly finishKey?: number;
  /** 加一 = 让创建坞的「取消」丢掉当前链。 */
  readonly cancelKey?: number;
  /** 编辑态点中一个点（点空白 = null）。 */
  readonly onPickPoint?: (point: number | null) => void;
  /** Shift 点中的第二个点（再点一次同一个 / 点空白 = null）。 */
  readonly onPickSecond?: (point: number | null) => void;
  /** 面内自由加点：落点已是骨局部。 */
  readonly onAddPoint?: (part: string, point: readonly [number, number]) => void;
  /** 编辑态点中一条边（`additive` = Shift 加选 / 减选）或空白。 */
  readonly onPickEdge?: (edge: [number, number] | null, additive: boolean) => void;
  readonly onPickFace?: (face: number | null) => void;
  /** 拖点抬手：整份点集一次落盘，按 `part` 找部件。 */
  readonly onPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  /** 编辑态双击边：在边的中点加一个点（拓扑重排交给运行时）。 */
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
  /** 拖角改盒（对象态）：落盘仍是"改这块的形"，与右栏数值同一条写盘路。 */
  readonly onBox: (part: string, box: Box) => void;
  /** 创建工具抬手 / 收尾：几何已换算到 `bone` 的局部坐标，盒由点集现算。 */
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
}
export function PaintCanvas({ proto, width, height, bone, part, showBones, edit = false, editSub = 'point', addMode = null, point = null, point2 = null, edges = null, face = null, createTool, createOpts = {}, showGrid = true, showAxes = true, fitKey = 0, finishKey = 0, cancelKey = 0, onPick, onAng, onPickPart, onPickPoint, onPickSecond, onAddPoint, onPickEdge, onPickFace, onPoints, onInsertPoint, onBox, onDraftPart, onDraftBone, onBoneDraft }: PaintCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [cursor, setCursor] = useState('grab');
  const overrideRef = useRef<{ bone: string; ang: number } | null>(null);
  const dragRef = useRef<{ bone: string; joint: { x: number; y: number } } | null>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  /** 拖角预览：`box` 是这一块的局部盒，抬 pointer 才落盘。 */
  const resizeRef = useRef<{ part: string; index: number; box: Box; changed: boolean } | null>(null);
  /** 拖点预览：点集是这一块的骨局部快照，抬 pointer 才落盘。 */
  const pointPreviewRef = useRef<{ part: string; points: readonly (readonly [number, number])[] } | null>(null);
  const pointDragRef = useRef<{ part: string; index: number; start: { x: number; y: number }; points0: readonly (readonly [number, number])[]; changed: boolean } | null>(null);
  /** `null` = 用"适配素材"那一份；一旦缩放/平移过就换成自己的值。 */
  const viewRef = useRef<Viewport | null>(null);
  const fitRef = useRef<Fit | null>(null);
  const sticksRef = useRef<readonly Stick[]>([]);
  const partsRef = useRef<readonly { readonly id: string; readonly box: Box }[]>([]);
  const angRef = useRef(onAng);
  angRef.current = onAng;
  const boxRef = useRef(onBox);
  boxRef.current = onBox;
  const [version, repaint] = useCanvasVersion(ref, fitKey, () => {
    viewRef.current = null;
  });
  useCanvasZoom(ref, fitRef, viewRef, edit, repaint);
  const create = usePaintCreate({ proto, bone, createTool, createOpts, onDraftPart, onDraftBone, onBoneDraft, repaint });
  useEffect(() => {
    if (finishKey > 0) create.finish();
  }, [finishKey]);
  useEffect(() => {
    if (cancelKey > 0) create.cancel();
  }, [cancelKey]);
  useEffect(() => {
    setCursor(addMode === null ? 'grab' : 'crosshair');
  }, [addMode]);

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
    const pointPreview = pointPreviewRef.current;
    const angled = over === null ? proto : withAng(proto, over.bone, over.ang);
    const shaped = resize === null ? angled : withBox(angled, resize.part, resize.box);
    const view = pointPreview === null ? shaped : withPoints(shaped, pointPreview.part, pointPreview.points);
    const box = measureFig(view, {});
    const fit = fitOf(box, w, h);
    fitRef.current = fit;
    const cam = viewRef.current ?? fit;
    // 底色 / 网格 / 坐标轴先画，实例盖在上面——与 draw 的 `paint()` 同序。
    drawBackdrop(ctx, w, h, cam, { grid: showGrid, axes: showAxes });
    const raster: Raster = contextRaster(ctx);
    ctx.save();
    ctx.translate(cam.ox, cam.oy);
    ctx.scale(cam.scale, cam.scale);
    drawFig(view, {}, raster, world(0, 0));
    ctx.restore();
    const sticks = boneSticksOf(view, {});
    sticksRef.current = sticks;
    const boxes = figPartBoxes(view, {});
    partsRef.current = boxes;
    if (showBones || createTool === 'bone') {
      drawSticks(ctx, sticks, cam, bone);
      // 建骨是对象态的画法：骨链预览要压在骨链上，不能因为画了骨就提前收笔。
      create.preview(ctx, cam);
      return;
    }
    if (edit) {
      const handles = part === null ? null : partHandlesOf(view, part);
      if (handles !== null && handles.points !== null) {
        drawPoints(ctx, handles.points, editSub === 'point' ? point : null, cam, editSub === 'point' ? point2 : null);
        if (editSub === 'edge' && edges !== null) for (const item of edges) drawEdgePick(ctx, handles.points, item, cam);
        if (editSub === 'face' && face !== null && handles.faces?.[face] !== undefined) {
          drawFacePick(ctx, handles.points, handles.faces[face]!, cam);
        }
      }
      return;
    }
    drawPartBox(ctx, boxes.find((item) => item.id === part)?.box ?? null, cam);
    const handles = part === null ? null : partHandlesOf(view, part);
    if (handles !== null) drawHandles(ctx, handles.corners, cam);
    create.preview(ctx, cam);
  }, [proto, width, height, bone, part, showBones, edit, editSub, point, point2, edges, face, version, addMode, showGrid, showAxes, createTool]);
  /** 指针 → 素材局部坐标（画布被 CSS 缩放过，`offsetX` 是 CSS 像素，要先换算）。 */
  const localOf = (event: { readonly clientX: number; readonly clientY: number }): { x: number; y: number } | null => {
    const el = ref.current;
    const fit = fitRef.current;
    if (el === null || fit === null) return null;
    const rect = el.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * el.width) / rect.width;
    const y = ((event.clientY - rect.top) * el.height) / rect.height;
    return toLocal(x, y, viewRef.current ?? fit);
  };
  const down = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const point = localOf(event);
    const fit = fitRef.current;
    if (point === null || fit === null) return;
    const cam = viewRef.current ?? fit;
    if (!showBones) {
      if (create.down(point, 9 / cam.scale)) {
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      if (edit) {
        const handles = part === null ? null : partHandlesOf(proto, part);
        if (handles === null) return;
        if (addMode !== null) {
          if (handles.local === null) return;
          const hit = addHitOf(handles, point, 8 / cam.scale, addMode);
          if (hit === null) return;
          if (hit.kind === 'inside') onAddPoint?.(part!, hit.point);
          else onInsertPoint?.(part!, hit.a, hit.b, hit.point);
          return;
        }
        if (handles.points === null || handles.local === null) return;
        if (editSub === 'edge') {
          const hit = handles.edges === null ? null : hitEdge(handles.local, handles.edges, point, 8 / cam.scale);
          onPickEdge?.(hit === null ? null : [hit.a, hit.b], event.shiftKey);
          return;
        }
        if (editSub === 'face') {
          const hit = handles.faces === null ? -1 : hitFace(handles.local, handles.faces, point);
          onPickFace?.(hit < 0 ? null : hit);
          return;
        }
        const index = hitPoint(handles.points, point, 9 / cam.scale);
        if (index >= 0 && event.shiftKey) {
          onPickSecond?.(index);
          return;
        }
        onPickPoint?.(index < 0 ? null : index);
        if (index >= 0) {
          pointDragRef.current = { part: part!, index, start: point, points0: handles.local, changed: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        return;
      }
      // 对象态：先看有没有抓住选中块的四角（拖角改盒），再看点中了哪一块（后画的在上面，所以倒序），
      // 点空白 = 放下选中并开始平移。
      const handles = part === null ? null : partHandlesOf(proto, part);
      const index = handles === null ? -1 : hitHandle(handles.corners, point, 12 / cam.scale);
      const target = proto.parts.find((item) => item.id === part);
      if (handles !== null && index >= 0 && target !== undefined) {
        resizeRef.current = { part: part!, index, box: target.box, changed: false };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      const hit = [...partsRef.current].reverse().find((item) => inBox(point, item.box)) ?? null;
      onPickPart(hit === null ? null : hit.id);
      if (hit !== null) return;
      panRef.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    // 中键 = 平移；左键点空白也平移（draw 的对象态习惯），点到骨才是拖骨。
    const id = hitBone(sticksRef.current, point, 10 / cam.scale);
    if (event.button === 1 || id === null) {
      panRef.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    onPick(id);
    const stick = sticksRef.current.find((item) => item.id === id);
    if (stick === undefined) return;
    dragRef.current = { bone: id, joint: { x: stick.x1, y: stick.y1 } };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (createTool !== null) {
      const point = localOf(event);
      const cam = viewRef.current ?? fitRef.current;
      if (point !== null && cam !== null && create.move(point, 9 / cam.scale)) return;
    }
    const pan = panRef.current;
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
    const point = localOf(event);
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
      const onCorner = handles !== null && point !== null && hitHandle(handles.corners, point, 12 / cam.scale) >= 0;
      setCursor(showBones ? 'crosshair' : createTool !== null ? 'crosshair' : onCorner ? 'nwse-resize' : 'grab');
      return;
    }
    if (point === null) return;
    const ang = round1(angleAt(drag.joint, point) - parentWorldAng(proto, drag.bone));
    overrideRef.current = { bone: drag.bone, ang };
    repaint();
  };
  const up = (): void => {
    panRef.current = null;
    if (createTool !== null && create.up()) {
      repaint();
      return;
    }
    const drag = dragRef.current;
    const over = overrideRef.current;
    const resize = resizeRef.current;
    const pointDrag = pointDragRef.current;
    const pointPreview = pointPreviewRef.current;
    dragRef.current = null;
    overrideRef.current = null;
    resizeRef.current = null;
    pointDragRef.current = null;
    pointPreviewRef.current = null;
    if (pointDrag !== null) {
      if (pointDrag.changed && pointPreview !== null && pointPreview.part === pointDrag.part) {
        onPoints?.(pointDrag.part, pointPreview.points);
      }
      repaint();
      return;
    }
    if (resize !== null) {
      if (resize.changed) boxRef.current(resize.part, resize.box);
      repaint();
      return;
    }
    if (drag !== null && over !== null && over.bone === drag.bone) angRef.current(drag.bone, over.ang);
  };

  /** 双击边：屏幕 8px 内取最近边，在两端中点插一个点（draw 默认 edgeAddMode='mid'）。 */
  const dbl = (event: MouseEvent<HTMLCanvasElement>): void => {
    if (createTool === 'line' || createTool === 'poly') {
      create.finish();
      return;
    }
    if (!edit || editSub !== 'point' || part === null) return;
    const cam = viewRef.current ?? fitRef.current;
    const local = localOf(event);
    if (cam === null || local === null) return;
    const handles = partHandlesOf(proto, part);
    if (handles === null || handles.local === null || handles.edges === null) return;
    const hit = hitEdge(handles.local, handles.edges, local, 8 / cam.scale);
    if (hit === null) return;
    const a = handles.local[hit.a]!;
    const b = handles.local[hit.b]!;
    onInsertPoint?.(part, hit.a, hit.b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  };

  return (
    <canvas
      ref={ref}
      data-testid="paint-canvas"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={dbl}
      onContextMenu={(event) => {
        if (createTool === 'line' || createTool === 'poly') {
          event.preventDefault();
          create.finish();
        }
      }}
      style={{ width: '100%', height: '100%', display: 'block', cursor, touchAction: 'none' }}
    />
  );
}

