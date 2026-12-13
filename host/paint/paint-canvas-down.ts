// 画布按下策略：归点 → 绑定拾取 → 非骨架（创建 / 编辑 / 对象）→ 骨架（平移 / 拖骨 / 姿态）。
// 只做分支与 ref 落点，绘制与数据仍在 `PaintCanvas` / `PaintShell`。
import type { PointerEvent } from 'react';
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { Viewport } from '../app/canvas/view.ts';
import type { Box } from '../../contract/types.ts';
import type { Stick } from '../../runtime/bones.ts';
import type { PaintWeightHandle } from './usePaintWeight.ts';
import { angleAt, hitBone, partFrameOf, partHandlesOf } from './paint-geom.ts';
import { hitBoneJoint } from './paint-bone-hit.ts';
import { addHitOf } from './paint-add.ts';
import { hitEdge, hitFace, hitPoint } from './paint-points.ts';
import { hitHandle, inBox } from './paint-canvas-geom.ts';
import { groupObbOf, obbHandleOf, rotatableOf } from './paint-canvas-rotate.ts';
import type { Obb } from './paint-canvas-rotate.ts';
import { obbScaleHandlesOf } from './paint-canvas-scale.ts';

interface Point {
  readonly x: number;
  readonly y: number;
}

interface PointDrag {
  readonly part: string;
  readonly index: number;
  readonly start: Point;
  readonly points0: readonly (readonly [number, number])[];
  changed: boolean;
}

interface ResizeDrag {
  readonly part: string;
  readonly index: number;
  readonly box: Box;
  changed: boolean;
}

/** 对象态拖动：一块或整组，抬手才写盘（多块按顺序逐条提交）。 */
export interface MoveDrag {
  readonly start: Point;
  readonly ids: readonly string[];
  readonly boxes: readonly { readonly id: string; readonly box: Box }[];
  dx: number;
  dy: number;
  changed: boolean;
}

/** 组旋转会话：中心与起手角定死，拖动只算增量；预览与落盘都按 `proto0` 重算，不累积误差。 */
export interface RotateDrag {
  readonly center: Point;
  readonly a0: number;
  readonly ids: readonly string[];
  readonly proto0: CanvasProto;
  da: number;
  changed: boolean;
}

/** 组缩放会话：中心与起手柄定死，拖动只改投影比；预览与落盘都按 `proto0` 重算。 */
export interface ScaleDrag {
  readonly center: Point;
  readonly from: Point;
  readonly ids: readonly string[];
  readonly proto0: CanvasProto;
  factor: number;
  changed: boolean;
}


interface BoxHit {
  readonly id: string;
  readonly box: Box;
}

export function lockedPart(proto: CanvasProto, id: string): boolean {
  const part = proto.parts.find((item) => item.id === id);
  return part?.layer !== undefined && proto.layers?.find((layer) => layer.id === part.layer)?.locked === true;
}

export function hiddenPart(proto: CanvasProto, id: string): boolean {
  return proto.parts.find((item) => item.id === id)?.visible === false;
}

export interface CanvasDownOptions {
  readonly event: PointerEvent<HTMLCanvasElement>;
  readonly point: Point;
  readonly cam: Viewport;
  readonly proto: CanvasProto;
  readonly part: string | null;
  /** 对象态多选的整组（含 active）。 */
  readonly parts: readonly string[];
  /** 对象态多选：>1 时不画单块把手、空白左键起框选。 */
  readonly multi: boolean;
  readonly space: boolean;
  readonly showBones: boolean;
  readonly boneEdit: boolean;
  readonly poseMode: boolean;
  readonly bindPick: boolean;
  readonly edit: boolean;
  readonly editSub: PaintEditSub;
  readonly addMode: PaintAddMode | null;
  readonly weight: PaintWeightHandle | null;
  readonly weightAtRef: { current: Point | null };
  readonly weightDragRef: { current: boolean };
  readonly sticks: readonly Stick[];
  readonly boxes: readonly BoxHit[];
  readonly panRef: { current: Point | null };
  readonly dragRef: { current: { readonly bone: string; readonly joint: Point } | null };
  readonly poseDragRef: { current: { readonly bone: string; readonly joint: Point; readonly a0: number; readonly p0: number; readonly ik: boolean } | null };
  readonly pointDragRef: { current: PointDrag | null };
  readonly resizeRef: { current: ResizeDrag | null };
  /** 对象态拖动（一块 / 整组）的临时盒。 */
  readonly moveRef: { current: MoveDrag | null };
  /** 对象态整组旋转：只在多选且都能平移局部几何时起手。 */
  readonly rotateRef: { current: RotateDrag | null };
  /** 对象态整组缩放：拖 8 个方柄之一，绕整组中心等比缩放。 */
  readonly scaleRef: { current: ScaleDrag | null };
  /** 框选：起手点在素材局部坐标，抬手按实例任一角是否落在框内选。 */
  readonly marqueeRef: { current: { a: Point; b: Point; add: boolean; moved: boolean } | null };
  readonly ikRef: { current: readonly string[] | null };
  readonly ikOnRef: { current: boolean };
  readonly poseRef: { current: Readonly<Record<string, number>> };
  readonly createDown: (point: Point, tolerance: number) => boolean;
  readonly capture: () => void;
  readonly onBind: (bone: string) => void;
  readonly onPick: (bone: string | null, additive?: boolean) => void;
  /** 对象态骨树框：当前选中骨的 OBB（有部件选中时不生效，draw 同）。 */
  readonly rigObb: Obb | null;
  readonly selBones: readonly string[];
  /** 起手一次骨树拖动：`mode` 平移 / 缩放 / 旋转，`scope` 是要变换的选中骨（runtime 再展开子树）。 */
  readonly onStartRig: (mode: 'move' | 'scale' | 'rotate', point: Point, obb: Obb | null, handle: number, scope: readonly string[]) => void;
  readonly onPickPart: (part: string | null, additive?: boolean) => void;
  readonly onPickParts?: (parts: readonly string[], additive: boolean) => void;
  readonly onPickPoint?: (point: number | null) => void;
  readonly onPickSecond?: (point: number | null) => void;
  readonly onAddPoint?: (part: string, point: readonly [number, number]) => void;
  readonly onPickEdge?: (edge: [number, number] | null, additive: boolean) => void;
  readonly onPickFace?: (face: number | null) => void;
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
}

export function canvasPointerDown(options: CanvasDownOptions): void {
  const { event, point, cam, boneEdit, bindPick, showBones, weight, weightAtRef, weightDragRef, sticks } = options;
  if (boneEdit && weight?.active && event.button === 0) {
    weightAtRef.current = point;
    if (weight.press(point, event.altKey)) {
      weightDragRef.current = true;
      options.capture();
    }
    return;
  }
  if (bindPick) {
    const id = hitBone(sticks, point, 10 / cam.scale);
    if (id !== null) options.onBind(id);
    return;
  }
  if (!showBones) {
    downNoBones(options);
    return;
  }
  // 对象态骨和部件同屏（draw 的 objectView）：**实例优先**，实例没挡住才轮到骨；
  // 都没中再走对象路由（框选 / 平移 / 四角柄）。
  if (!boneEdit && !options.poseMode) {
    if (partUnderPointer(options, point)) {
      downNoBones(options);
      return;
    }
    if (downObjectBone(options)) return;
    downNoBones(options);
    return;
  }
  downBones(options);
}

/**
 * 指针是否压在部件上（draw 的拾取顺序：实例优先，其次骨）。
 *
 * 只看"看得见且没锁"的部件：压在盒里算，压在当前部件露在盒外的角 / 边柄上也算
 * （否则拖角会被骨抢走）。多选时单块柄本来就不画，直接看盒。
 */
export function partUnderPointer(
  options: Pick<CanvasDownOptions, 'proto' | 'part' | 'multi' | 'boxes' | 'cam'>,
  point: Point,
): boolean {
  const { proto, part, multi, boxes, cam } = options;
  if (!multi && part !== null && !lockedPart(proto, part) && !hiddenPart(proto, part)) {
    const handles = partHandlesOf(proto, part);
    if (handles !== null && hitHandle([...handles.corners, ...handles.sides], point, 12 / cam.scale) >= 0) return true;
  }
  return boxes.some((item) => !lockedPart(proto, item.id) && !hiddenPart(proto, item.id) && inBox(point, item.box));
}

/** 对象态点骨：骨树框的柄 → 骨骼 → 没中再落回对象路由（部件 / 框选 / 平移）。 */
function downObjectBone(options: CanvasDownOptions): boolean {
  const { event, point, cam, sticks } = options;
  if (event.button === 1) return false;
  const rig = options.rigObb;
  // 骨树框的柄只在没选部件时可用（draw 的 `rigHandleAt` 先看 `sel.shapes.length`）。
  if (rig !== null && options.parts.length === 0) {
    const rotate = obbHandleOf(rig, cam);
    if (Math.hypot(point.x - rotate.knob.x, point.y - rotate.knob.y) <= rotate.radius) {
      options.onStartRig('rotate', point, rig, -1, options.selBones);
      return true;
    }
    const scale = hitHandle(obbScaleHandlesOf(rig), point, 12 / cam.scale);
    if (scale >= 0) {
      options.onStartRig('scale', point, rig, scale, options.selBones);
      return true;
    }
  }
  const joint = hitBoneJoint(sticks, point, 10 / cam.scale);
  const id = joint !== null ? joint.id : hitBone(sticks, point, 7 / cam.scale);
  if (id === null) return false;
  if (event.shiftKey) {
    options.onPick(id, true);
    return true;
  }
  const keep = options.selBones.length > 1 && options.selBones.includes(id);
  if (!keep) options.onPick(id, false);
  options.onStartRig('move', point, null, -1, keep ? options.selBones : [id]);
  return true;
}

function downNoBones(options: CanvasDownOptions): void {
  const { event, point, cam, proto, part, edit, editSub, addMode, panRef, pointDragRef, resizeRef } = options;
  if (options.createDown(point, 9 / cam.scale)) {
    options.capture();
    return;
  }
  if (edit) {
    const handles = part === null ? null : partHandlesOf(proto, part);
    if (handles === null) return;
    if (addMode !== null) {
      if (handles.local === null) return;
      const hit = addHitOf(handles, point, 8 / cam.scale, addMode);
      if (hit === null) return;
      if (hit.kind === 'inside') options.onAddPoint?.(part!, hit.point);
      else options.onInsertPoint?.(part!, hit.a, hit.b, hit.point);
      return;
    }
    if (handles.points === null || handles.local === null) return;
    if (editSub === 'edge') {
      const hit = handles.edges === null ? null : hitEdge(handles.local, handles.edges, point, 8 / cam.scale);
      options.onPickEdge?.(hit === null ? null : [hit.a, hit.b], event.shiftKey);
      return;
    }
    if (editSub === 'face') {
      const hit = handles.faces === null ? -1 : hitFace(handles.local, handles.faces, point);
      options.onPickFace?.(hit < 0 ? null : hit);
      return;
    }
    const index = hitPoint(handles.points, point, 9 / cam.scale);
    if (index >= 0 && event.shiftKey) {
      options.onPickSecond?.(index);
      return;
    }
    options.onPickPoint?.(index < 0 ? null : index);
    if (index >= 0) {
      pointDragRef.current = { part: part!, index, start: point, points0: handles.local, changed: false };
      options.capture();
    }
    return;
  }
  // 多选：先看组框 8 个方柄（等比缩放），再看旋转柄（draw 的柄序：0–7 缩放、8 旋转）。
  if (scaleDown(options)) return;
  if (rotateDown(options)) return;
  // 对象态：先看四角（拖角改盒），再看点中哪块（后画的在上，倒序），空白 = 框选 / 平移。
  const handles = part === null || options.multi || lockedPart(proto, part) || hiddenPart(proto, part) ? null : partHandlesOf(proto, part);
  const index = handles === null ? -1 : hitHandle([...handles.corners, ...handles.sides], point, 12 / cam.scale);
  const target = proto.parts.find((item) => item.id === part);
  if (handles !== null && index >= 0 && target !== undefined) {
    resizeRef.current = { part: part!, index, box: target.box, changed: false };
    options.capture();
    return;
  }
  const hit = [...options.boxes].reverse().find((item) => !lockedPart(proto, item.id) && !hiddenPart(proto, item.id) && inBox(point, item.box)) ?? null;
  if (hit !== null) {
    // Shift 只加减选；其余情况按下即准备拖动：已选的整组一起动，未选的先替换选择再动。
    if (event.shiftKey) {
      options.onPickPart(hit.id, true);
      return;
    }
    const inGroup = options.parts.length > 1 && options.parts.includes(hit.id);
    if (!inGroup) options.onPickPart(hit.id);
    const ids = inGroup ? options.parts : [hit.id];
    const boxes = ids
      .map((id) => proto.parts.find((item) => item.id === id))
      .filter((item) => item !== undefined)
      .map((item) => ({ id: item.id, box: item.box }));
    options.moveRef.current = { start: point, ids, boxes, dx: 0, dy: 0, changed: false };
    options.capture();
    return;
  }
  // 空白：中键 / 空格 = 平移（不动选择集）；其余左键不按 Shift 先清空（draw 同）再起框选。
  blankDown(options);
}

function blankDown(options: CanvasDownOptions): void {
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

/** 组缩放柄命中：只对多选成立；8 个方柄都在组 OBB 上，命中半径 10px。 */
function scaleDown(options: CanvasDownOptions): boolean {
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
function rotateDown(options: CanvasDownOptions): boolean {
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

/** 单块的世界支点：显式 `pivot` 优先，否则盒中心；读不到帧就退回盒中心。 */
function singlePivotOf(proto: CanvasProto, id: string): Point {
  const part = proto.parts.find((item) => item.id === id);
  if (part === undefined) return { x: 0, y: 0 };
  const center = part.pivot ?? [part.box.x + part.box.w / 2, part.box.y + part.box.h / 2];
  const frame = partFrameOf(proto, id);
  return frame === null ? { x: center[0]!, y: center[1]! } : frame.toWorld({ x: center[0]!, y: center[1]! });
}

function downBones(options: CanvasDownOptions): void {
  const { event, point, cam, proto, poseMode, boneEdit, sticks, panRef, dragRef, poseDragRef, ikRef, ikOnRef, poseRef } = options;
  const joint = hitBoneJoint(sticks, point, 10 / cam.scale);
  if (event.button === 1) {
    panRef.current = { x: event.clientX, y: event.clientY };
    options.capture();
    return;
  }
  if (joint === null) {
    const seg = hitBone(sticks, point, 7 / cam.scale);
    if (seg !== null) {
      options.onPick(seg, event.shiftKey);
      return;
    }
    panRef.current = { x: event.clientX, y: event.clientY };
    options.capture();
    return;
  }
  if (event.shiftKey) {
    options.onPick(joint.id, true);
    return;
  }
  options.onPick(joint.id);
  if (poseMode) {
    let target = joint.id;
    if (joint.which === 'origin') {
      const owner = proto.bones.find((item) => item.id === joint.id);
      if (owner?.parent === null || owner?.parent === undefined) return;
      target = owner.parent;
    }
    const stick = sticks.find((item) => item.id === target);
    if (stick === undefined) return;
    const origin = { x: stick.x1, y: stick.y1 };
    const chain = ikRef.current;
    const tail = chain === null ? undefined : chain[chain.length - 1];
    const ikDrag = joint.which === 'end' && ikOnRef.current && tail === target;
    poseDragRef.current = { bone: target, joint: origin, a0: angleAt(origin, point), p0: poseRef.current[target] ?? 0, ik: ikDrag };
    options.capture();
    return;
  }
  if (!boneEdit) return;
  const stick = sticks.find((item) => item.id === joint.id);
  if (stick === undefined) return;
  dragRef.current = { bone: joint.id, joint: { x: stick.x1, y: stick.y1 } };
  options.capture();
}

