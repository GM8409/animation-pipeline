// 剪辑画布手势里的纯数值/命中换算：拖动阈值、镜头框热区、镜头平移缩放、卡片四角拉伸与视图平移。
import { clampCameraZoom } from '../../runtime/camera.ts';
import type { CameraPose } from '../../runtime/camera.ts';
import { clampCameraPose } from './clip-camera.ts';
import type { CameraFrame } from './clip-camera.ts';
import { toWorld } from './clip-scale.ts';
import type { ScreenPoint, View } from './clip-scale.ts';

const MIN_CARD_DIM = 4;

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round2 = (value: number): number => Math.round(value * 100) / 100;

const turnVec = (x: number, y: number, rot: number): ScreenPoint => {
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};

/** 指针从按下点移动是否已经越过拖动阈值（旧逻辑：`Math.hypot(...) < threshold` 就还不动）。 */
export function dragPassed(
  startX: number,
  startY: number,
  nowX: number,
  nowY: number,
  threshold: number,
): boolean {
  return !(Math.hypot(nowX - startX, nowY - startY) < threshold);
}

/** 镜头取景框命中：固定视图不命中；未激活/未选中/无预览不命中；外扩 8px 热区，内侧命中要求已选中镜头。 */
export function hitCameraFrameOf(input: {
  readonly cameraFixed: boolean;
  readonly visible: boolean;
  readonly selected: boolean;
  readonly hasPending: boolean;
  readonly rect: CameraFrame;
  readonly point: ScreenPoint;
}): boolean {
  if (input.cameraFixed) return false;
  if (!input.visible && !input.selected && !input.hasPending) return false;
  const r = input.rect;
  const point = input.point;
  const pad = 8;
  const inOuter =
    point.x >= r.x - pad && point.x <= r.x + r.w + pad && point.y >= r.y - pad && point.y <= r.y + r.h + pad;
  if (!inOuter) return false;
  const inInner =
    point.x >= r.x + pad && point.x <= r.x + r.w - pad && point.y >= r.y + pad && point.y <= r.y + r.h - pad;
  if (inInner) return input.selected;
  return true;
}

/** 拖镜头：固定视图里拖世界 = 反方向移动镜头；普通视图里拖镜头框 = 同方向移动镜头。 */
export function cameraPanPose(input: {
  readonly mode: 'pan-fixed' | 'frame-move';
  readonly startPose: CameraPose;
  readonly dx: number;
  readonly dy: number;
  readonly viewScale: number;
}): CameraPose {
  const dir = input.mode === 'pan-fixed' ? -1 : 1;
  const dx = input.dx / input.viewScale;
  const dy = input.dy / input.viewScale;
  return clampCameraPose({
    cx: input.startPose.cx + dir * dx,
    cy: input.startPose.cy + dir * dy,
    zoom: input.startPose.zoom,
  });
}

/** 滚轮缩放因子（向下滚缩小，向上滚放大）。 */
export function wheelZoomFactor(deltaY: number): number {
  return Math.exp(-deltaY * 0.0015);
}

/** 滚轮/按钮缩放镜头：保持固定取景框中心与指针下的世界点不动，换算新机位中心。 */
export function cameraZoomPose(input: {
  readonly pose: CameraPose;
  readonly factor: number;
  readonly point: ScreenPoint;
  readonly frame: CameraFrame;
  readonly view: View;
  readonly outW: number;
}): CameraPose {
  const nextZoom = clampCameraZoom(input.pose.zoom * input.factor);
  const centerX = input.frame.x + input.frame.w / 2;
  const centerY = input.frame.y + input.frame.h / 2;
  const worldUnderPointer = toWorld(input.point, input.view);
  const newScale = (input.frame.w * nextZoom) / input.outW;
  const cx = worldUnderPointer.x - (input.point.x - centerX) / newScale;
  const cy = worldUnderPointer.y - (input.point.y - centerY) / newScale;
  return clampCameraPose({ cx, cy, zoom: nextZoom });
}

export interface CardResizeResult {
  readonly width: number;
  readonly height: number;
  /** 静态实例钉住对角后的新中心；有关键帧的实例调用方只取宽高。 */
  readonly x: number;
  readonly y: number;
}

/** 卡片四角自由拉伸：静态实例钉住对角补偿中心，有关键帧实例只改宽高（围绕中心）。 */
export function cardResizeOf(input: {
  readonly staticPlacement: boolean;
  readonly corner: number;
  readonly localNow: ScreenPoint;
  readonly fromLocal: ScreenPoint;
  readonly startCard: { readonly width: number; readonly height: number };
  readonly basePose: { readonly x: number; readonly y: number; readonly rot: number; readonly scale: number };
}): CardResizeResult {
  const signs: readonly (readonly [number, number])[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const [sx, sy] = signs[input.corner] ?? [1, 1];
  if (input.staticPlacement) {
    const w0 = input.startCard.width;
    const h0 = input.startCard.height;
    const ox = -sx * (w0 / 2);
    const oy = -sy * (h0 / 2);
    const width = Math.max(MIN_CARD_DIM, round1((input.localNow.x - ox) * sx));
    const height = Math.max(MIN_CARD_DIM, round1((input.localNow.y - oy) * sy));
    const edgeX = ox + sx * width;
    const edgeY = oy + sy * height;
    const centerLocalX = (ox + edgeX) / 2;
    const centerLocalY = (oy + edgeY) / 2;
    const delta = turnVec(
      centerLocalX * input.basePose.scale,
      centerLocalY * input.basePose.scale,
      input.basePose.rot,
    );
    return {
      width,
      height,
      x: round2(input.basePose.x + delta.x),
      y: round2(input.basePose.y + delta.y),
    };
  }
  const width = Math.max(MIN_CARD_DIM, round1(input.startCard.width + sx * (input.localNow.x - input.fromLocal.x)));
  const height = Math.max(MIN_CARD_DIM, round1(input.startCard.height + sy * (input.localNow.y - input.fromLocal.y)));
  return { width, height, x: input.basePose.x, y: input.basePose.y };
}

/** 普通视图拖空白：只平移画幅原点，缩放不变。 */
export function viewPanOf(view0: View, dx: number, dy: number): View {
  return { scale: view0.scale, ox: view0.ox + dx, oy: view0.oy + dy };
}