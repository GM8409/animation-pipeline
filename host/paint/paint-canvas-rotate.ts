// 组旋转：控件几何 + 一次刚性变换的换算。预览与落盘走同一个 runtime 编辑（`editPartOf`），
// 不允许画布自己再算一套旋转公式——那会和 `drawFig` 的"骨帧 → 缩放 → 绕支点转"分叉。
import type { Viewport } from '../app/canvas/view.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import { partFrameOf } from './paint-geom.ts';

export interface RotatePoint {
  readonly x: number;
  readonly y: number;
}

export interface RotateEdit {
  readonly part: string;
  readonly deg: number;
  readonly origin: readonly [number, number];
}

/** 带朝向的整组框：`u = (cos rot, sin rot)` 是宽轴，`v = (-sin, cos)` 是高轴（屏幕 y 向下，与 `rot` 同向）。 */
export interface Obb {
  readonly cx: number;
  readonly cy: number;
  readonly hw: number;
  readonly hh: number;
  readonly rot: number;
}

const axesOf = (rot: number) => {
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { u: { x: cos, y: sin }, v: { x: -sin, y: cos } };
};

/** 一块部件画出来的四个世界角点（盒 → 绕支点自转 → 骨帧）。 */
function partCornersOf(proto: CanvasProto, id: string): RotatePoint[] | null {
  const part = proto.parts.find((item) => item.id === id);
  const frame = partFrameOf(proto, id);
  if (part === undefined || frame === null) return null;
  const { x, y, w, h } = part.box;
  const [px, py] = part.pivot ?? [x + w / 2, y + h / 2];
  const rad = ((part.rot ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners: [number, number][] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  return corners.map(([qx, qy]) => frame.toWorld({ x: px + (qx - px) * cos - (qy - py) * sin, y: py + (qx - px) * sin + (qy - py) * cos }));
}

/**
 * 选中集的整组 OBB：朝向取第一块的世界角（draw 的组框也是拿第一块的 `rot` 当框朝向），
 * 其余成员的**实际角点**投影到这个朝向里取包围。这样组旋转时框会跟着转、柄贴着指针；
 * 只拿成员 AABB 投影会在 45° 时把框撑大一圈。
 */
export function groupObbOf(proto: CanvasProto, ids: readonly string[]): Obb | null {
  const first = ids.map((id) => proto.parts.find((item) => item.id === id)).find((part) => part !== undefined);
  if (first === undefined) return null;
  const frame = partFrameOf(proto, first.id);
  const rot = ((frame?.ang ?? 0) + (first.rot ?? 0)) % 360;
  const { u, v } = axesOf(rot);
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const id of ids) {
    for (const q of partCornersOf(proto, id) ?? []) {
      const a = q.x * u.x + q.y * u.y;
      const b = q.x * v.x + q.y * v.y;
      u0 = Math.min(u0, a);
      u1 = Math.max(u1, a);
      v0 = Math.min(v0, b);
      v1 = Math.max(v1, b);
    }
  }
  if (!Number.isFinite(u0)) return null;
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  return {
    cx: u.x * cu + v.x * cv,
    cy: u.y * cu + v.y * cv,
    hw: (u1 - u0) / 2,
    hh: (v1 - v0) / 2,
    rot,
  };
}

export function obbCornersOf(obb: Obb): RotatePoint[] {
  const { u, v } = axesOf(obb.rot);
  const signs: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  return signs.map(([a, b]) => ({
    x: obb.cx + u.x * obb.hw * a + v.x * obb.hh * b,
    y: obb.cy + u.y * obb.hw * a + v.y * obb.hh * b,
  }));
}

/** 顶边中点：`center - v * hh`（屏幕上方）。 */
export function obbTopOf(obb: Obb): RotatePoint {
  const { v } = axesOf(obb.rot);
  return { x: obb.cx - v.x * obb.hh, y: obb.cy - v.y * obb.hh };
}

/**
 * 组旋转柄：顶边中点沿框的高轴再外伸 24 屏幕像素（draw 的 `rotateHandlePos`），
 * 命中半径 7px。偏移按 `cam.scale` 折回世界单位，缩放到 20% 时柄不会缩进框里。
 */
export function obbHandleOf(obb: Obb, cam: Viewport): { readonly top: RotatePoint; readonly knob: RotatePoint; readonly radius: number } {
  const { v } = axesOf(obb.rot);
  const top = obbTopOf(obb);
  const out = 24 / cam.scale;
  return { top, knob: { x: top.x - v.x * out, y: top.y - v.y * out }, radius: 7 / cam.scale };
}

/** 组旋转只对这些部件成立：点集/盒几何、手绘实例才能平移局部几何；path / 文字 / 媒体没有可平移的局部坐标。 */
export function rotatableOf(proto: CanvasProto, ids: readonly string[]): boolean {
  return ids.every((id) => {
    const part = proto.parts.find((item) => item.id === id);
    return part !== undefined && (part.paint.type === 'paint' || (part.paint.type === 'shape' && part.paint.path === undefined));
  });
}

/** 一次组旋转换算成逐块编辑：把世界组中心落到每块自己的骨局部坐标系。 */
export function rotateEditsOf(proto: CanvasProto, ids: readonly string[], center: RotatePoint, deg: number): RotateEdit[] {
  return ids.map((id) => {
    const frame = partFrameOf(proto, id);
    if (frame === null) throw new Error(`原型里没有部件 "${id}"`);
    const local = frame.toLocal(center);
    return { part: id, deg, origin: [local.x, local.y] as const };
  });
}

/** 拖动中的预览：与落盘同一个 runtime 编辑，保证"看到的"就是"写下去的"。 */
export function rotatedPreviewOf(proto: CanvasProto, edits: readonly RotateEdit[]): CanvasProto {
  return editPartOf(proto, { k: 'rotateAll', edits });
}
