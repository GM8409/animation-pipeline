// 剪辑区画布：底色 / 网格 / 坐标轴 + 与素材台面同一套画布交互
// （滚轮缩放锚在指针、中键 / 空格 / 左键拖动平移、双击回适配）
// + 摄像机取景框：世界中的可选中矩形（白色虚线框）；勾选「摄像机幕布」且选中时框外压暗；
// 非固定时点框选中、拖框内移动、拖四角改大小；固定时 fit 到摄像机区域并钉在视口中心。
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Box, InstanceView } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { frameAt } from '../../../runtime/render.ts';
import { timelineStore } from '../../app/state.ts';
import { onLiveT } from '../../app/live-t.ts';
import { useSnap } from '../../store/useSnap.ts';
import { contextRaster } from '../../components/canvas/raster2d.ts';
import type { Viewport } from '../../viewport.ts';
import type { PaintShow } from '../docks/ViewDock.tsx';
import { drawBackdrop } from './backdrop.ts';
import { CanvasViewport } from './CanvasViewport.tsx';
import { useCanvasVersion } from './paint-canvas-size.ts';
import type { Fit } from './paint-geom.ts';
import { useSpacePan } from '../hooks/useSpacePan.ts';
import {
  cameraCorners,
  cameraScreenRect,
  cameraWorldScreenRect,
  dragCamera,
  hitCameraBorder,
  hitCameraHandle,
  pointInRect,
} from './clip-camera.ts';
import type { CameraDrag, ClipCamera, ClipCameraRect } from './clip-camera.ts';
import {
  applyInstanceDraft,
  dragInstance,
  handleCursor,
  hitInstanceAt,
  hitSelectionHandle,
  selectionFrameOf,
  startInstanceDrag,
} from '../clip/clip-transform.ts';
import type { InstanceDrag, InstanceDraft } from '../clip/clip-transform.ts';

const CAMERA_MASK = 'rgba(0, 0, 0, 0.62)';
const CAMERA_HANDLE_SIZE = 6;
const FIT_PAD = 56;

/** 把这一帧的实例按当前世界视口画到画布上（与素材台面同一套世界 → 屏幕映射）。 */
function drawStageInstances(
  ctx: CanvasRenderingContext2D,
  stage: Stage,
  instances: ReturnType<typeof frameAt>['instances'],
  view: Viewport,
): void {
  const raster = contextRaster(ctx);
  ctx.save();
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.scale, view.scale);
  for (const instance of instances) {
    const material = stage.materials.get(instance.proto);
    if (material === undefined) continue;
    ctx.save();
    raster.alpha(Math.max(0, Math.min(1, instance.alpha)));
    material.draw(raster, instance);
    ctx.restore();
  }
  ctx.restore();
}

function drawInstanceSelection(
  ctx: CanvasRenderingContext2D,
  instance: InstanceView,
  view: Viewport,
  showHandles: boolean,
): void {
  const frame = selectionFrameOf(instance, view);
  ctx.save();
  ctx.strokeStyle = 'rgba(143, 180, 255, 0.95)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  frame.corners.forEach((corner, index) => {
    if (index === 0) ctx.moveTo(corner.x, corner.y);
    else ctx.lineTo(corner.x, corner.y);
  });
  ctx.closePath();
  ctx.stroke();
  if (showHandles) {
    // 四角缩放手柄：与素材台面对象态同一套蓝方块，沿旋转后的 OBB 边角摆。
    ctx.setLineDash([]);
    for (const corner of frame.corners) {
      ctx.fillStyle = '#4d86c8';
      ctx.strokeStyle = '#0b0b0f';
      ctx.lineWidth = 1;
      ctx.fillRect(corner.x - 4, corner.y - 4, 8, 8);
      ctx.strokeRect(corner.x - 4, corner.y - 4, 8, 8);
    }
    // 顶部旋转柄：暖黄细线 + 小圆，与绘画台 `drawRotateHandle` 同一观感。
    ctx.strokeStyle = 'rgba(255, 206, 110, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(frame.top.x, frame.top.y);
    ctx.lineTo(frame.knob.x, frame.knob.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = '#141821';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.4;
    ctx.arc(frame.knob.x, frame.knob.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawCameraBox(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rect: ClipCameraRect,
  selected: boolean,
  maskOn: boolean,
  showHandles: boolean,
): void {
  ctx.save();
  if (maskOn && selected) {
    // 外部遮罩：整张画布挖掉摄像机这块洞（evenodd 一圈搞定，框移出画布也不会画歪）。
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = CAMERA_MASK;
    ctx.fill('evenodd');
  }
  // 白色虚线框。
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = selected ? 1.4 : 1;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  if (selected && showHandles) {
    ctx.setLineDash([]);
    for (const corner of cameraCorners(rect)) {
      const x = corner.x - CAMERA_HANDLE_SIZE / 2;
      const y = corner.y - CAMERA_HANDLE_SIZE / 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, CAMERA_HANDLE_SIZE, CAMERA_HANDLE_SIZE);
      ctx.strokeStyle = 'rgba(18, 21, 27, 0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, CAMERA_HANDLE_SIZE, CAMERA_HANDLE_SIZE);
    }
  }
  ctx.restore();
}

export interface ClipCanvasProps {
  readonly show: PaintShow;
  /** 剪辑段渲染用的舞台（scene → stage，异步构建）；null = 还没就绪，只画底图与摄像机。 */
  readonly stage?: Stage | null;
  readonly clipId?: string | null;
  readonly selectedInstanceId?: string | null;
  /** 列表里点一行 / 导入素材后递增：fit 到该实例；同一个 tick 只 fit 一次。 */
  readonly focusTick?: number;
  readonly cameraOn?: boolean;
  readonly camera: ClipCamera;
  readonly cameraSelected?: boolean;
  readonly cameraFixed?: boolean;
  readonly onCameraSelect?: (selected: boolean) => void;
  readonly onCameraChange?: (next: ClipCamera) => void;
  /** 摄像机拖拽松手：写回工程文件的一次提交（拖动中只走 onCameraChange 预览）。 */
  readonly onCameraCommit?: (next: ClipCamera) => void;
  /** 框选摆放态：左键在画布上拖出虚线框（优先于摄像机拖动 / 平移），光标变十字。 */
  readonly bboxMode?: boolean;
  /** 虚线框松手：返回世界坐标矩形（宽高为正），由上层据此摆放新实例。 */
  readonly onBBoxPick?: (box: Box) => void;
  /** 选择工具：点实例 / 拖 bbox 移动 / 拖四角等比缩放。 */
  readonly selectMode?: boolean;
  /** 画布点选实例（null = 点空白清空）；不触发 fit。 */
  readonly onPickInstance?: (id: string | null) => void;
  /** 拖拽松手时提交一次基础变换（x / y / scale）；返回 false 表示写盘失败。 */
  readonly onTransformInstance?: (id: string, next: InstanceDraft) => Promise<boolean> | void;
}

export function ClipCanvas({
  show,
  stage = null,
  clipId = null,
  selectedInstanceId = null,
  focusTick,
  cameraOn = false,
  camera,
  cameraSelected = false,
  cameraFixed = false,
  onCameraSelect,
  onCameraChange,
  onCameraCommit,
  bboxMode = false,
  onBBoxPick,
  selectMode = false,
  onPickInstance,
  onTransformInstance,
}: ClipCanvasProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<Viewport | null>(null);
  const fitRef = useRef<Fit | null>(null);
  const fitKeyRef = useRef('');
  // 只在显式 fit（focusTick 递增）时适配视图：普通选中 / 新增实例改变 selectedInstanceId 不自动动视角。
  const lastFocusRef = useRef<number | null>(focusTick ?? null);
  const dragRef = useRef<CameraDrag | null>(null);
  const cameraLastRef = useRef<ClipCamera | null>(null);
  const bboxRef = useRef<{ readonly pointerId: number; readonly x0: number; readonly y0: number; x1: number; y1: number } | null>(null);
  const xformDragRef = useRef<InstanceDrag | null>(null);
  // 拖拽松手后的落盘等待期保留预览，等 stage 更新/失败再清掉，避免闪回旧位置。
  const xformLiveRef = useRef<{ readonly id: string; readonly draft: InstanceDraft } | null>(null);
  const [hoverCursor, setHoverCursor] = useState('default');
  const { spaceRef, space } = useSpacePan();
  const [version, repaint] = useCanvasVersion(ref, 0, () => { viewRef.current = null; });
  // 播放头（全片时刻）：静态位置来自 timelineStore.t，播放中每帧走 live-t 旁路（不写 store）。
  // 画布按当前时刻求真实帧——拖时间轴和播放是同一个口径：时刻变，素材就变（appear / move / type 按 t 演）；
  // 播放只是把时刻按真实秒自动往前推。此刻还没登场 / 已退场的实例不画、也点不中。
  const storeT = useSnap(timelineStore, (s) => s.t);
  const playing = useSnap(timelineStore, (s) => s.playing);
  const liveRef = useRef(storeT);
  useEffect(() => {
    liveRef.current = storeT;
    repaint();
  }, [storeT]);
  useEffect(() => onLiveT((live) => {
    liveRef.current = live;
    repaint();
  }), []);

  /** 当前播放头时刻这一帧的实例（真实帧：拖时间轴与播放看到的是同一份求值结果）。 */
  const frameInstances = (): readonly InstanceView[] => {
    if (stage === null) return [];
    try {
      return frameAt(stage, liveRef.current).instances;
    } catch {
      return [];
    }
  };

  const shownInstances = (instances: readonly InstanceView[]): readonly InstanceView[] => {
    const live = xformLiveRef.current;
    if (live === null) return instances;
    return instances.map((instance) => (instance.id === live.id ? applyInstanceDraft(instance, live.draft) : instance));
  };

  const selectHit = (sx: number, sy: number): { readonly kind: 'handle'; readonly handle: number } | { readonly kind: 'instance'; readonly view: InstanceView } | null => {
    if (!selectMode || stage === null) return null;
    const view = viewRef.current ?? fitRef.current;
    if (view === null) return null;
    const instances = shownInstances(frameInstances());
    const selected = selectedInstanceId === null ? undefined : instances.find((item) => item.id === selectedInstanceId);
    if (selected !== undefined) {
      const handle = hitSelectionHandle(selected, view, sx, sy);
      if (handle >= 0) return { kind: 'handle', handle };
    }
    const hit = hitInstanceAt(instances, view, sx, sy);
    return hit === null ? null : { kind: 'instance', view: hit };
  };

  useEffect(() => {
    if (xformLiveRef.current === null) return;
    xformLiveRef.current = null;
    repaint();
  }, [stage, clipId]);

  useEffect(() => {
    if (xformDragRef.current === null && xformLiveRef.current === null) return;
    xformDragRef.current = null;
    xformLiveRef.current = null;
    repaint();
  }, [clipId]);

  // 固定：点下「固定」那一下 fit 到当前摄像机区域；此后平移 / 缩放只改世界视图，
  // 摄像机屏幕矩形由 cameraScreenRect 钉在视口中心，不跟 view 走。
  useEffect(() => {
    if (!cameraFixed) return;
    const canvas = ref.current;
    if (canvas === null) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return;
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    const screen = cameraScreenRect(width, height, camera);
    const scale = screen.w / camera.w;
    viewRef.current = {
      scale,
      ox: screen.x - camera.x * scale,
      oy: screen.y - camera.y * scale,
    };
    repaint();
  }, [cameraFixed, camera.x, camera.y, camera.w, camera.h]);

  // 点素材列表一行 / 导入素材后 fit 到该实例：stage 还没构建好时先不动，等 stage 到了再补一次。
  useEffect(() => {
    if (focusTick === undefined || selectedInstanceId === null || stage === null || clipId === null) return;
    if (lastFocusRef.current === focusTick) return;
    const box = frameInstances().find((item) => item.id === selectedInstanceId)?.box ?? null;
    if (box === null) return;
    const canvas = ref.current;
    if (canvas === null) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return;
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    const pad = Math.min(FIT_PAD, Math.min(width, height) * 0.18);
    const usableW = Math.max(1, width - pad * 2);
    const usableH = Math.max(1, height - pad * 2);
    const scale = Math.max(0.001, Math.min(usableW / Math.max(box.w, 1), usableH / Math.max(box.h, 1)));
    viewRef.current = {
      scale,
      ox: width / 2 - (box.x + box.w / 2) * scale,
      oy: height / 2 - (box.y + box.h / 2) * scale,
    };
    lastFocusRef.current = focusTick;
    repaint();
  }, [focusTick, selectedInstanceId, stage, clipId, repaint]);

  useEffect(() => {
    if (bboxMode || bboxRef.current === null) return;
    bboxRef.current = null;
    repaint();
  }, [bboxMode, repaint]);

  useEffect(() => {
    const canvas = ref.current;
    if (canvas === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const key = `${width}x${height}`;
    if (fitRef.current === null || fitKeyRef.current !== key) {
      // 空白画布：原点居中、缩放 1；之后滚轮 / 平移只改 viewRef，双击回到这份适配。
      fitRef.current = { scale: 1, ox: width / 2, oy: height / 2 };
      fitKeyRef.current = key;
    }
    const fit = fitRef.current;
    if (fit === null) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const view = viewRef.current ?? fit;
    drawBackdrop(ctx, width, height, view, { grid: show.grid, axes: show.axes });
    if (stage !== null) {
      const instances = shownInstances(frameInstances());
      drawStageInstances(ctx, stage, instances, view);
      if (selectedInstanceId !== null) {
        const selected = instances.find((item) => item.id === selectedInstanceId);
        if (selected !== undefined) drawInstanceSelection(ctx, selected, view, selectMode);
      }
    }
    if (cameraOn) {
      const screenRect = cameraFixed
        ? cameraScreenRect(width, height, camera)
        : cameraWorldScreenRect(camera, view);
      drawCameraBox(
        ctx,
        width,
        height,
        screenRect,
        cameraSelected,
        show.cameraMask,
        cameraSelected && !cameraFixed,
      );
    }
    const draft = bboxRef.current;
    if (draft !== null) {
      const x = Math.min(draft.x0, draft.x1);
      const y = Math.min(draft.y0, draft.y1);
      const w = Math.abs(draft.x1 - draft.x0);
      const h = Math.abs(draft.y1 - draft.y0);
      ctx.save();
      ctx.fillStyle = 'rgba(143, 180, 255, 0.10)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(143, 180, 255, 0.95)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  }, [version, storeT, playing, show.grid, show.axes, show.cameraMask, cameraOn, camera, cameraSelected, cameraFixed, stage, clipId, selectedInstanceId, selectMode]);

  const beginDrag = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    mode: 'move' | 'resize',
    handle: number,
    x: number,
    y: number,
  ): void => {
    dragRef.current = { mode, handle, startX: x, startY: y, camera0: camera };
    cameraLastRef.current = null;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 某些环境没有指针捕获也能拖，move/up 照常走。
    }
  };

  const startSelectDrag = (event: ReactPointerEvent<HTMLCanvasElement>, x: number, y: number): boolean => {
    if (!selectMode || stage === null) return false;
    const view = viewRef.current ?? fitRef.current;
    if (view === null) return false;
    const hit = selectHit(x, y);
    if (hit === null) return false;
    const base = hit.kind === 'handle'
      ? shownInstances(frameInstances()).find((item) => item.id === selectedInstanceId)
      : hit.view;
    if (hit.kind === 'instance' && hit.view.id !== selectedInstanceId) onPickInstance?.(hit.view.id);
    if (base === undefined) return false;
    const mode = hit.kind === 'handle' ? (hit.handle === 4 ? 'rotate' : 'scale') : 'move';
    const handle = hit.kind === 'handle' ? hit.handle : -1;
    xformDragRef.current = startInstanceDrag(view, base, mode, handle, x, y);
    xformLiveRef.current = null;
    setHoverCursor(mode === 'move' ? 'move' : mode === 'rotate' ? 'grabbing' : handleCursor(handle));
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 没有指针捕获也能继续拖。
    }
    repaint();
    return true;
  };

  const beforePan = (event: ReactPointerEvent<HTMLCanvasElement>): boolean => {
    if (bboxMode && event.button === 0) {
      const canvas = ref.current;
      if (canvas === null) return false;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      bboxRef.current = { pointerId: event.pointerId, x0: x, y0: y, x1: x, y1: y };
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // 没有指针捕获也能靠 move 更新虚线框。
      }
      repaint();
      return true;
    }
    if (selectMode && event.button === 0) {
      const canvas = ref.current;
      if (canvas !== null) {
        const bounds = canvas.getBoundingClientRect();
        const sx = event.clientX - bounds.left;
        const sy = event.clientY - bounds.top;
        if (startSelectDrag(event, sx, sy)) return true;
        if (selectedInstanceId !== null) onPickInstance?.(null);
      }
    }
    if (!cameraOn || cameraFixed || event.button !== 0) return false;
    const canvas = ref.current;
    if (canvas === null) return false;
    const view = viewRef.current ?? fitRef.current;
    if (view === null) return false;
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const rect = cameraWorldScreenRect(camera, view);
    if (cameraSelected) {
      const handle = hitCameraHandle(rect, x, y, 10);
      if (handle >= 0) {
        beginDrag(event, 'resize', handle, x, y);
        return true;
      }
      if (pointInRect(x, y, rect) || hitCameraBorder(rect, x, y, 8)) {
        beginDrag(event, 'move', -1, x, y);
        return true;
      }
      onCameraSelect?.(false);
      return false;
    }
    if (hitCameraBorder(rect, x, y, 8) || pointInRect(x, y, rect)) {
      onCameraSelect?.(true);
      beginDrag(event, 'move', -1, x, y);
      return true;
    }
    return false;
  };

  const cameraMove = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const canvas = ref.current;
    if (canvas !== null) {
      const bounds = canvas.getBoundingClientRect();
      const sx = event.clientX - bounds.left;
      const sy = event.clientY - bounds.top;
      const drag0 = bboxRef.current;
      if (drag0 !== null) {
        drag0.x1 = sx;
        drag0.y1 = sy;
        repaint();
        return;
      }
      const xd = xformDragRef.current;
      if (xd !== null) {
        if (Math.hypot(sx - xd.startX, sy - xd.startY) >= 2) xd.moved = true;
        if (xd.moved) {
          xd.draft = dragInstance(xd, sx, sy);
          xformLiveRef.current = { id: xd.id, draft: xd.draft };
          repaint();
        }
        return;
      }
      if (selectMode && !space && dragRef.current === null) {
        const hit = selectHit(sx, sy);
        const next = hit === null ? 'default' : hit.kind === 'handle' ? handleCursor(hit.handle) : 'move';
        setHoverCursor((prev) => (prev === next ? prev : next));
      }
    }
    const drag = dragRef.current;
    if (drag === null) return;
    if (canvas === null) return;
    const view = viewRef.current ?? fitRef.current;
    if (view === null) return;
    const bounds = canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const nextCamera = dragCamera(drag, x, y, view);
    cameraLastRef.current = nextCamera;
    onCameraChange?.(nextCamera);
  };

  const cameraUp = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const draft = bboxRef.current;
    if (draft !== null) {
      bboxRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      repaint();
      const sx = Math.min(draft.x0, draft.x1);
      const sy = Math.min(draft.y0, draft.y1);
      const sw = Math.abs(draft.x1 - draft.x0);
      const sh = Math.abs(draft.y1 - draft.y0);
      const view = viewRef.current ?? fitRef.current;
      if (view === null || sw < 6 || sh < 6) return;
      onBBoxPick?.({
        x: (sx - view.ox) / view.scale,
        y: (sy - view.oy) / view.scale,
        w: sw / view.scale,
        h: sh / view.scale,
      });
      return;
    }
    const xd = xformDragRef.current;
    if (xd !== null) {
      xformDragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (!xd.moved) {
        repaint();
        return;
      }
      const live = { id: xd.id, draft: xd.draft };
      const clearLive = (): void => {
        if (xformLiveRef.current !== live) return;
        xformLiveRef.current = null;
        repaint();
      };
      xformLiveRef.current = live;
      repaint();
      const result = onTransformInstance?.(xd.id, xd.draft);
      if (result === undefined) clearLive();
      else void result.then((ok) => { if (!ok) clearLive(); }, clearLive);
      return;
    }
    if (dragRef.current === null) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const committed = cameraLastRef.current;
    cameraLastRef.current = null;
    if (committed !== null) onCameraCommit?.(committed);
  };

  return (
    <CanvasViewport
      testId="clip-canvas"
      ariaLabel="剪辑区画布"
      canvasRef={ref}
      viewRef={viewRef}
      fitRef={fitRef}
      repaint={repaint}
      spaceRef={spaceRef}
      leftPan
      cursor={space ? 'grab' : bboxMode ? 'crosshair' : selectMode ? hoverCursor : 'default'}
      resetOnDoubleClick
      onBeforePan={beforePan}
      onMove={cameraMove}
      onUp={cameraUp}
      onLeave={() => setHoverCursor('default')}
    />
  );
}