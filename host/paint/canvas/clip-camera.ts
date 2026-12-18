// 剪辑区摄像机（取景框）的几何与拖拽纯函数：世界矩形 / 屏幕矩形 / 点选 / 四角缩放。
import type { Viewport } from '../../viewport.ts';

export interface ClipCamera {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ClipCameraRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 默认 400×300 横框（4:3），世界原点居中。 */
export const DEFAULT_CLIP_CAMERA: ClipCamera = { x: -200, y: -150, w: 400, h: 300 };
export const CAMERA_MIN_SIZE = 12;

/** 固定模式下摄像机钉在视口中心：按视口 86% 内按比例 fit。 */
export function cameraScreenRect(width: number, height: number, camera: ClipCamera): ClipCameraRect {
  const scale = Math.min((width * 0.86) / camera.w, (height * 0.86) / camera.h);
  const w = camera.w * scale;
  const h = camera.h * scale;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

/** 非固定模式：世界矩形经过当前视图换算到画布 CSS px。 */
export function cameraWorldScreenRect(camera: ClipCamera, view: Viewport): ClipCameraRect {
  return {
    x: view.ox + camera.x * view.scale,
    y: view.oy + camera.y * view.scale,
    w: camera.w * view.scale,
    h: camera.h * view.scale,
  };
}

export function cameraCorners(rect: ClipCameraRect): readonly { readonly x: number; readonly y: number }[] {
  return [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
}

/** 四角手柄命中（0 左上 / 1 右上 / 2 右下 / 3 左下）；没中返回 -1。 */
export function hitCameraHandle(rect: ClipCameraRect, x: number, y: number, tolerance: number): number {
  const corners = cameraCorners(rect);
  return corners.findIndex((point) => Math.hypot(point.x - x, point.y - y) <= tolerance);
}

export function pointInRect(x: number, y: number, rect: ClipCameraRect): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/** 点选虚线框：只有离边不超过 tolerance 的一圈算命中，不抢框内空白。 */
export function hitCameraBorder(rect: ClipCameraRect, x: number, y: number, tolerance: number): boolean {
  const outer = { x: rect.x - tolerance, y: rect.y - tolerance, w: rect.w + tolerance * 2, h: rect.h + tolerance * 2 };
  if (!pointInRect(x, y, outer)) return false;
  const inner = { x: rect.x + tolerance, y: rect.y + tolerance, w: Math.max(0, rect.w - tolerance * 2), h: Math.max(0, rect.h - tolerance * 2) };
  return !pointInRect(x, y, inner);
}

export interface CameraDrag {
  readonly mode: 'move' | 'resize';
  readonly handle: number;
  readonly startX: number;
  readonly startY: number;
  readonly camera0: ClipCamera;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** 拖拽一帧 → 新摄像机世界矩形；resize 时固定对角，最小边 `CAMERA_MIN_SIZE`。 */
export function dragCamera(drag: CameraDrag, x: number, y: number, view: Viewport): ClipCamera {
  const c0 = drag.camera0;
  if (drag.mode === 'move') {
    return {
      ...c0,
      x: round1(c0.x + (x - drag.startX) / view.scale),
      y: round1(c0.y + (y - drag.startY) / view.scale),
    };
  }
  const worldX = (x - view.ox) / view.scale;
  const worldY = (y - view.oy) / view.scale;
  const right = c0.x + c0.w;
  const bottom = c0.y + c0.h;
  if (drag.handle === 0) {
    const w = Math.max(CAMERA_MIN_SIZE, right - worldX);
    const h = Math.max(CAMERA_MIN_SIZE, bottom - worldY);
    return { x: round1(right - w), y: round1(bottom - h), w: round1(w), h: round1(h) };
  }
  if (drag.handle === 1) {
    const w = Math.max(CAMERA_MIN_SIZE, worldX - c0.x);
    const h = Math.max(CAMERA_MIN_SIZE, bottom - worldY);
    return { x: c0.x, y: round1(bottom - h), w: round1(w), h: round1(h) };
  }
  if (drag.handle === 2) {
    return {
      x: c0.x,
      y: c0.y,
      w: round1(Math.max(CAMERA_MIN_SIZE, worldX - c0.x)),
      h: round1(Math.max(CAMERA_MIN_SIZE, worldY - c0.y)),
    };
  }
  const w = Math.max(CAMERA_MIN_SIZE, right - worldX);
  const h = Math.max(CAMERA_MIN_SIZE, worldY - c0.y);
  return { x: round1(right - w), y: c0.y, w: round1(w), h: round1(h) };
}