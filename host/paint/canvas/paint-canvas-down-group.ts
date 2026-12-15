// 对象态按下的"组变换 / 空白"分支（从 `paint-canvas-down.ts` 切出，压 400 行文件硬线）：
// 组缩放柄、组/单块旋转柄、空白处平移或起框选。只做命中判定与 ref 落点，不写盘。
import { angleAt } from './paint-geom.ts';
import { groupObbOf, obbHandleOf, rotatableOf } from './paint-canvas-rotate.ts';
import { obbScaleHandlesOf } from './paint-canvas-scale.ts';
import { lockedPart, hiddenPart } from './paint-canvas-down.ts';
import { singlePivotOf } from './paint-bone-down.ts';
import type { CanvasDownOptions } from './paint-canvas-down.ts';

/** 组缩放柄命中：只对多选成立；8 个方柄都在组 OBB 上，命中半径 10px。 */
export function scaleDown(options: CanvasDownOptions): boolean {
  const { event, point, cam, proto } = options;
  if (event.button !== 0) return false;
  const ids = options.parts.length > 1 ? options.parts : [];
  if (ids.length < 2 || !rotatableOf(proto, ids)) return false;
  const obb = groupObbOf(proto, ids);
  if (obb === null) return false;
  const handles = obbScaleHandlesOf(obb);
  const index = handles.findIndex((item) => Math.hypot(point.x - item.x, point.y - item.y) <= 10 / cam.scale);
  if (index < 0) return false;
  options.scaleRef.current = {
    center: { x: obb.cx, y: obb.cy },
    from: handles[index]!,
    ids: [...ids],
    proto0: proto,
    factor: 1,
    changed: false,
  };
  options.capture();
  return true;
}

/** 对象态旋转柄命中：多选 = 组 OBB；单选 = 这块自己的 OBB。柄在顶边中点外侧 24px，半径 10px。 */
export function rotateDown(options: CanvasDownOptions): boolean {
  const { event, point, cam, proto, part } = options;
  if (event.button !== 0) return false;
  const ids = options.parts.length > 1 ? options.parts : part === null || lockedPart(proto, part) || hiddenPart(proto, part) ? [] : [part];
  if (ids.length === 0 || !rotatableOf(proto, ids)) return false;
  const obb = groupObbOf(proto, ids);
  if (obb === null) return false;
  const handle = obbHandleOf(obb, cam);
  if (Math.hypot(point.x - handle.knob.x, point.y - handle.knob.y) > 10 / cam.scale) return false;
  // 单块绕自己的支点转（draw 的 rotate 就是绕 pivot），整组绕组框中心转。
  const center = ids.length > 1 ? { x: obb.cx, y: obb.cy } : singlePivotOf(proto, ids[0]!);
  options.rotateRef.current = {
    center,
    a0: angleAt(center, point),
    ids: [...ids],
    proto0: proto,
    da: 0,
    changed: false,
  };
  options.capture();
  return true;
}

/** 空白处：中键 / 空格 = 平移（不动选择集）；其余左键不按 Shift 先清空（draw 同）再起框选。 */
export function blankDown(options: CanvasDownOptions): void {
  const { event, point } = options;
  if (event.button === 1 || options.space) {
    options.panRef.current = { x: event.clientX, y: event.clientY };
    options.capture();
    return;
  }
  if (!event.shiftKey) {
    options.onPickPart(null);
    // draw 的 `clearSelection` 是实例 + 骨一起清；只清实例会留下旧骨让「绑定」直接生效。
    options.onPick(null, false);
  }
  options.marqueeRef.current = { a: point, b: point, add: event.shiftKey, moved: false };
  options.capture();
}
