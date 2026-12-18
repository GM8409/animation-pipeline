// 画布上直接操作选中实例的纯运算：手柄几何、命中判定、移动 / 等比缩放 / 旋转的数值换算。
//
// 坐标系口径与画布一致：x/y 是包围盒中心；rot 绕中心（度数，屏幕 y 向下顺时针为正）；
// scale 绕中心等比。指针位置换算成世界坐标后在这里算，ClipStage 只负责事件与写关键帧。
import type { CoreTransform } from '../../contract/schema/clip-core.ts';
import { clamp, projectPoint, toScreen } from './clip-scale.ts';
import type { ScreenPoint, View, WorldBox } from './clip-scale.ts';

export type TransformKind = 'move' | 'scale' | 'rotate';

export interface TransformHandleHit {
  readonly kind: 'scale' | 'rotate';
  /** 0 左上、1 右上、2 右下、3 左下（仅 scale 命中时有）。 */
  readonly corner?: number;
}

export interface HandleGeometry {
  /** 四角（左上、右上、右下、左下）的屏幕位置。 */
  readonly corners: readonly ScreenPoint[];
  /** 顶边中点的屏幕位置。 */
  readonly topMid: ScreenPoint;
  /** 旋转手柄（顶边中点往「上」偏 ROTATE_STEM_PX 像素）的屏幕位置。 */
  readonly rotate: ScreenPoint;
}

/** 手柄命中半径（屏幕像素，不随画布缩放变化）。 */
export const HANDLE_HIT_PX = 9;
/** 旋转手柄离顶边中点的屏幕距离。 */
export const ROTATE_STEM_PX = 24;
export const MIN_SCALE = 0.01;
export const MAX_SCALE = 100;

const distOf = (a: ScreenPoint, b: ScreenPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 选中实例的四个角手柄 + 一条朝上的旋转手柄（都以屏幕像素给出）。 */
export function handlesOf(box: WorldBox, base: CoreTransform, center: ScreenPoint, view: View): HandleGeometry {
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ].map((point) => projectPoint(point, base, center, view));
  const tl = corners[0] as ScreenPoint;
  const tr = corners[1] as ScreenPoint;
  const topMid = { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 };
  const centerScreen = toScreen({ x: base.x, y: base.y }, view);
  const dx = topMid.x - centerScreen.x;
  const dy = topMid.y - centerScreen.y;
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-6 ? dx / len : 0;
  const uy = len > 1e-6 ? dy / len : -1;
  const rotate = { x: topMid.x + ux * ROTATE_STEM_PX, y: topMid.y + uy * ROTATE_STEM_PX };
  return { corners, topMid, rotate };
}

/** 指针在哪个手柄上（取最近的一个）；都不在半径内返回 null。 */
export function pickTransformHandle(
  point: ScreenPoint,
  geometry: HandleGeometry,
  radius = HANDLE_HIT_PX,
): TransformHandleHit | null {
  let best: TransformHandleHit | null = null;
  let bestD = radius + 1e-9;
  const dRot = distOf(point, geometry.rotate);
  if (dRot <= radius) {
    best = { kind: 'rotate' };
    bestD = dRot;
  }
  for (let i = 0; i < geometry.corners.length; i += 1) {
    const d = distOf(point, geometry.corners[i] as ScreenPoint);
    if (d <= radius && d < bestD) {
      best = { kind: 'scale', corner: i };
      bestD = d;
    }
  }
  return best;
}

export interface TransformDragOptions {
  readonly center: ScreenPoint;
  /** 按下时的世界坐标。 */
  readonly from: ScreenPoint;
  /** 当前指针的世界坐标。 */
  readonly to: ScreenPoint;
  /** 按住 Shift：移动锁轴（只走位移大的那根轴）。 */
  readonly axisLock?: boolean;
  /** 按住 Shift：旋转吸附到 15° 的整数倍。 */
  readonly snap?: boolean;
}

const round = (value: number, digits: number): number => {
  const k = 10 ** digits;
  return Math.round(value * k) / k;
};

/**
 * 一次拖拽位移 → 新的基础变换通道（只含本次改的通道）。
 * 缩放与旋转都以 `center`（实例 x/y 即包围盒中心）为不动点，与求值口径一致。
 */
export function applyTransformDrag(
  start: CoreTransform,
  kind: TransformKind,
  options: TransformDragOptions,
): Partial<CoreTransform> {
  const { center, from, to } = options;
  if (kind === 'move') {
    let dx = to.x - from.x;
    let dy = to.y - from.y;
    if (options.axisLock === true) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    return { x: round(start.x + dx, 2), y: round(start.y + dy, 2) };
  }
  if (kind === 'scale') {
    const r0 = Math.hypot(from.x - center.x, from.y - center.y);
    if (!(r0 > 1e-6)) return { scale: start.scale };
    const r1 = Math.hypot(to.x - center.x, to.y - center.y);
    return { scale: round(clamp(start.scale * (r1 / r0), MIN_SCALE, MAX_SCALE), 3) };
  }
  const a0 = Math.atan2(from.y - center.y, from.x - center.x);
  const a1 = Math.atan2(to.y - center.y, to.x - center.x);
  let next = start.rot + ((a1 - a0) * 180) / Math.PI;
  if (options.snap === true) next = Math.round(next / 15) * 15;
  // 归一化到 (-180, 180]，避免连续拖几圈数字越滚越大。
  next = ((((next + 180) % 360) + 360) % 360) - 180;
  return { rot: round(next, 1) };
}