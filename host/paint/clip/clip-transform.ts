// 剪辑区实例选择框的几何与拖拽纯函数：OBB 四角等比缩放 / 顶部旋转柄 / 实例命中 / 移动。
// 画布只负责收集指针并重绘，预览与落盘共用这里算出来的 x / y / scale / rot。
import type { Box, InstanceView } from '../../../contract/types.ts';
import { world } from '../../../contract/types.ts';
import type { Viewport } from '../../viewport.ts';
import { normDeg, rotatePoint } from '../../../runtime/angle.ts';

export interface InstanceDraft {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly rot: number;
}

export interface InstanceDrag {
  readonly id: string;
  readonly mode: 'move' | 'scale' | 'rotate';
  readonly handle: number;
  readonly startX: number;
  readonly startY: number;
  readonly view: Viewport;
  readonly view0: InstanceView;
  readonly local0: Box;
  readonly at0: { readonly x: number; readonly y: number };
  readonly scale0: number;
  readonly rot0: number;
  readonly center0: { readonly x: number; readonly y: number };
  readonly startAngle: number;
  draft: InstanceDraft;
  moved: boolean;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface SelectionFrame {
  readonly corners: readonly ScreenPoint[];
  readonly top: ScreenPoint;
  readonly knob: ScreenPoint;
}

const round4 = (value: number): number => Math.round(value * 10000) / 10000;

/** 未旋转的局部盒（已含 scale，相对实例原点）。rot=0 且旧快照没带 localBox 时由世界盒反推。 */
function localBoxOf(instance: InstanceView): Box {
  if (instance.localBox !== undefined) return instance.localBox;
  return {
    x: instance.box.x - instance.at.x,
    y: instance.box.y - instance.at.y,
    w: instance.box.w,
    h: instance.box.h,
  };
}

function screenOf(point: { readonly x: number; readonly y: number }, view: Viewport): ScreenPoint {
  return { x: view.ox + point.x * view.scale, y: view.oy + point.y * view.scale };
}

function localCorners(local: Box): readonly (readonly [number, number])[] {
  return [
    [local.x, local.y],
    [local.x + local.w, local.y],
    [local.x + local.w, local.y + local.h],
    [local.x, local.y + local.h],
  ];
}

/** 选中框的屏幕几何：旋转后的四角 + 顶边中点 + 外侧 24px 的旋转柄（与绘画台观感同口径）。 */
export function selectionFrameOf(instance: InstanceView, view: Viewport): SelectionFrame {
  const local = localBoxOf(instance);
  const rot = instance.rot ?? 0;
  const corners = localCorners(local).map(([lx, ly]) => {
    const p = rotatePoint(lx, ly, rot);
    return screenOf({ x: instance.at.x + p.x, y: instance.at.y + p.y }, view);
  });
  const top = { x: (corners[0]!.x + corners[1]!.x) / 2, y: (corners[0]!.y + corners[1]!.y) / 2 };
  // 本地 (0,-1) 是屏幕"上"方向在框内的朝向；旋到世界/屏幕后沿它外伸。
  const up = rotatePoint(0, -1, rot);
  return { corners, top, knob: { x: top.x + up.x * 24, y: top.y + up.y * 24 } };
}

/** 手柄命中：0 左上 / 1 右上 / 2 右下 / 3 左下 / 4 旋转柄；没中返回 -1。 */
export function hitSelectionHandle(instance: InstanceView, view: Viewport, sx: number, sy: number, tolerance = 9): number {
  const frame = selectionFrameOf(instance, view);
  if (Math.hypot(frame.knob.x - sx, frame.knob.y - sy) <= tolerance + 2) return 4;
  return frame.corners.findIndex((corner) => Math.hypot(corner.x - sx, corner.y - sy) <= tolerance);
}

/** 点选实例：倒序（最上层优先）把指针逆旋转回实例局部系，再判未旋转局部盒。 */
export function hitInstanceAt(
  instances: readonly InstanceView[],
  view: Viewport,
  sx: number,
  sy: number,
): InstanceView | null {
  const wx = (sx - view.ox) / view.scale;
  const wy = (sy - view.oy) / view.scale;
  for (let i = instances.length - 1; i >= 0; i -= 1) {
    const instance = instances[i]!;
    const local = localBoxOf(instance);
    const q = rotatePoint(wx - instance.at.x, wy - instance.at.y, -(instance.rot ?? 0));
    if (q.x >= local.x && q.x <= local.x + local.w && q.y >= local.y && q.y <= local.y + local.h) return instance;
  }
  return null;
}

export function draftOf(instance: InstanceView): InstanceDraft {
  return { x: instance.at.x, y: instance.at.y, scale: instance.scale ?? 1, rot: instance.rot ?? 0 };
}

/** 把拖拽中的 x / y / scale / rot 叠加到一帧实例快照：保持局部盒相对原点的偏移，重算旋转后的世界 AABB。 */
export function applyInstanceDraft(instance: InstanceView, draft: InstanceDraft): InstanceView {
  const s0 = instance.scale ?? 1;
  const lb0 = localBoxOf(instance);
  const k = draft.scale / s0;
  const local: Box = {
    x: round4(lb0.x * k),
    y: round4(lb0.y * k),
    w: round4(lb0.w * k),
    h: round4(lb0.h * k),
  };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [lx, ly] of localCorners(local)) {
    const p = rotatePoint(lx, ly, draft.rot);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const base = {
    ...instance,
    at: world(draft.x, draft.y),
    scale: draft.scale,
    localBox: local,
    box: { x: round4(draft.x + x0), y: round4(draft.y + y0), w: round4(x1 - x0), h: round4(y1 - y0) },
  };
  if (draft.rot === 0) delete (base as { rot?: number }).rot;
  else (base as { rot?: number }).rot = draft.rot;
  return base;
}

export function startInstanceDrag(
  view: Viewport,
  instance: InstanceView,
  mode: 'move' | 'scale' | 'rotate',
  handle: number,
  startX: number,
  startY: number,
): InstanceDrag {
  const local0 = localBoxOf(instance);
  const rot0 = instance.rot ?? 0;
  const centerLocal = rotatePoint(local0.x + local0.w / 2, local0.y + local0.h / 2, rot0);
  const center0 = { x: instance.at.x + centerLocal.x, y: instance.at.y + centerLocal.y };
  const startWorld = { x: (startX - view.ox) / view.scale, y: (startY - view.oy) / view.scale };
  return {
    id: instance.id,
    mode,
    handle,
    startX,
    startY,
    view: { scale: view.scale, ox: view.ox, oy: view.oy },
    view0: instance,
    local0,
    at0: { x: instance.at.x, y: instance.at.y },
    scale0: instance.scale ?? 1,
    rot0,
    center0,
    startAngle: (Math.atan2(startWorld.y - center0.y, startWorld.x - center0.x) * 180) / Math.PI,
    draft: draftOf(instance),
    moved: false,
  };
}

/** 四角等比缩放：在框自身朝向下投影，固定对角；绕原点旋转后再反解原点，旋转状态同样成立。 */
function dragScale(drag: InstanceDrag, sx: number, sy: number): InstanceDraft {
  const view = drag.view;
  const lb = drag.local0;
  const rot = drag.rot0;
  const pointer = { x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale };
  const start = { x: (drag.startX - view.ox) / view.scale, y: (drag.startY - view.oy) / view.scale };
  const q = rotatePoint(pointer.x - drag.at0.x, pointer.y - drag.at0.y, -rot);
  const q0 = rotatePoint(start.x - drag.at0.x, start.y - drag.at0.y, -rot);
  const anchor = drag.handle === 0
    ? { x: lb.x + lb.w, y: lb.y + lb.h }
    : drag.handle === 1
      ? { x: lb.x, y: lb.y + lb.h }
      : drag.handle === 2
        ? { x: lb.x, y: lb.y }
        : { x: lb.x + lb.w, y: lb.y };
  const u0x = q0.x - anchor.x;
  const u0y = q0.y - anchor.y;
  const denom = u0x * u0x + u0y * u0y;
  const factor = denom > 1e-9 ? ((q.x - anchor.x) * u0x + (q.y - anchor.y) * u0y) / denom : 1;
  const newScale = Math.max(0.0001, round4(drag.scale0 * Math.max(0.02, factor)));
  const k2 = newScale / drag.scale0;
  // 锚点世界位置不变：at1 = anchorWorld − R(rot)·(anchorLocal·k2)。
  const anchorTurn = rotatePoint(anchor.x, anchor.y, rot);
  const anchorWorld = { x: drag.at0.x + anchorTurn.x, y: drag.at0.y + anchorTurn.y };
  const anchorNew = rotatePoint(anchor.x * k2, anchor.y * k2, rot);
  return {
    x: round4(anchorWorld.x - anchorNew.x),
    y: round4(anchorWorld.y - anchorNew.y),
    scale: newScale,
    rot,
  };
}

/** 旋转：绕选中框中心转；中心不动，按新角度反解实例原点（局部中心随朝向转）。 */
function dragRotate(drag: InstanceDrag, sx: number, sy: number): InstanceDraft {
  const view = drag.view;
  const pointer = { x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale };
  const angle = (Math.atan2(pointer.y - drag.center0.y, pointer.x - drag.center0.x) * 180) / Math.PI;
  const rot = normDeg(drag.rot0 + angle - drag.startAngle);
  const centerTurn = rotatePoint(drag.local0.x + drag.local0.w / 2, drag.local0.y + drag.local0.h / 2, rot);
  return {
    x: round4(drag.center0.x - centerTurn.x),
    y: round4(drag.center0.y - centerTurn.y),
    scale: drag.scale0,
    rot,
  };
}

export function dragInstance(drag: InstanceDrag, sx: number, sy: number): InstanceDraft {
  if (drag.mode === 'move') {
    return {
      x: round4(drag.at0.x + (sx - drag.startX) / drag.view.scale),
      y: round4(drag.at0.y + (sy - drag.startY) / drag.view.scale),
      scale: drag.scale0,
      rot: drag.rot0,
    };
  }
  if (drag.mode === 'rotate') return dragRotate(drag, sx, sy);
  return dragScale(drag, sx, sy);
}

/** 手柄对应的系统光标。 */
export function handleCursor(handle: number): string {
  if (handle === 4) return 'grab';
  return handle === 1 || handle === 3 ? 'nesw-resize' : 'nwse-resize';
}