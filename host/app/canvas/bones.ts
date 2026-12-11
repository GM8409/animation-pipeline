// B7c · 骨架态在画布上叠骨链（照 draw 的 `110-bound-instance.png`：骨压在半透明实例上）
//
// 三条来由：
//   · 进去之前骨架态只换坞、画布一点没变，人根本不知道"我选的是哪根骨"——手感缺失的根源；
//   · 骨的几何不能由 host 自己算：`Bone` / `Part` 是引擎私有类型，`runtime/bones.ts` 只递线；
//   · 坐标必须走 `screenBoxOf` 同一条取景链（含 depth 视差）+ 同一个 view，否则缩放一格子骨链就漂。
//
// 浮层纪律不变：这些像素**不进 frame、不进 callHash**，基线帧不受"当时看得见骨"影响。
import type { FrameInfo, InstanceView, Raster } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { screenBoxOf } from '../../../runtime/render.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
import type { BoneRef, Selection } from '../session.ts';
import type { Viewport } from './view.ts';
import { applyView } from './view.ts';

const BONE = '#ff9f43';
const BONE_ON = '#ffd166';
const LABEL = '#ffe0a3';
const JOINT = 3;
/** 骨名的抬升量：压在骨线上没人读得出来（B7c 第一版就是这么糊的）。 */
const LABEL_LIFT = 11;

/** 骨局部点 → 画布像素：与实例的盒子同一套取景（零宽盒就是"点"）。 */
function pixelOf(
  stage: Stage,
  frame: FrameInfo,
  instance: InstanceView,
  lx: number,
  ly: number,
  viewport: Viewport,
): { readonly x: number; readonly y: number } {
  const point = screenBoxOf(
    stage,
    frame.t,
    { x: instance.at.x + lx, y: instance.at.y + ly, w: 0, h: 0 },
    undefined,
    instance.depth,
  );
  const shot = applyView(point, viewport);
  return { x: shot.x, y: shot.y };
}

/**
 * 骨架态聚焦谁：优先对象态选中集，空了就用"这根骨属于谁"（B8c1）。
 *
 * 选骨不改 `shapes`（draw 的 `selectBone` 也不改 `shapeId`），所以骨架态里 `shapes` 常常是空的；
 * 画骨与命中骨必须用同一份 focus，否则会出现"看得见 A 的骨、点到 B 的骨"。
 */
export function boneFocus(selection: Selection): readonly string[] {
  if (selection.shapes.length > 0) return selection.shapes;
  return [...new Set(selection.bones.map((bone) => bone.instance))];
}

/** 该聚焦到哪几个实例的骨：`boneFocus` + "这根实例真有骨才算"（`focusOf` 的老口径）。 */
export function focusOf(stage: Stage, frame: FrameInfo, selection: Selection): readonly string[] {
  const ids = boneFocus(selection);
  if (ids.length === 0) return [];
  return ids.filter((id) => {
    const instance = frame.instances.find((item) => item.id === id);
    if (instance === undefined) return false;
    const proto = stage.prototypes.find((item) => item.kind === instance.proto);
    return proto !== undefined && boneSticksOf(proto, instance.structure).length > 0;
  });
}

/**
 * 画这一帧所有 fig 实例的骨链。
 *
 * `picked` 是当前选中的骨名：它们换成亮黄并加粗——骨是"一根一根"的，选中必须能落到单根上，
 * 而不是整只实例发亮。零长的骨（如 demo 的 `root`）不画线段、只留关节方块。
 *
 * `opts.focus` 非空时只画这几个实例的骨（B7i）：选中的是两个都有 `root` 的实例时，
 * 满屏都画出来、还都能点，"这根再往下加长是谁的"就说不清了。
 */
export function drawBones(
  raster: Raster,
  stage: Stage,
  frame: FrameInfo,
  viewport: Viewport,
  picked: readonly BoneRef[],
  opts?: { readonly focus?: readonly string[] },
): void {
  const focus = opts?.focus ?? [];
  raster.save();
  for (const instance of frame.instances) {
    if (focus.length > 0 && !focus.includes(instance.id)) continue;
    const proto = stage.prototypes.find((item) => item.kind === instance.proto);
    if (proto === undefined) continue;

    for (const stick of boneSticksOf(proto, instance.structure)) {
      const on = picked.some((pick) => pick.instance === instance.id && pick.bone === stick.id);
      const color = on ? BONE_ON : BONE;
      const a = pixelOf(stage, frame, instance, stick.x1, stick.y1, viewport);
      const b = pixelOf(stage, frame, instance, stick.x2, stick.y2, viewport);

      const zero = Math.abs(b.x - a.x) <= 0.5 && Math.abs(b.y - a.y) <= 0.5;
      if (!zero) {
        raster.path(`M ${a.x} ${a.y} L ${b.x} ${b.y}`, { stroke: color, lineWidth: on ? 3 : 2 });
      }
      raster.rect(a.x - JOINT, a.y - JOINT, JOINT * 2, JOINT * 2, color);
      // 零长的骨（根骨）与它的第一根子骨共用一个关节：名字再抬一行，否则两行字叠成一坨。
      raster.text(stick.id, a.x + JOINT + 4, a.y - (zero ? LABEL_LIFT + 13 : LABEL_LIFT), {
        align: 'left',
        font: '11px sans-serif',
        color: on ? BONE_ON : LABEL,
      });
    }
  }
  raster.restore();
}

/** 点到线段的距离：骨是线段不是盒子，用盒子命中会让"点在骨旁边 30px"也算选中。 */
function distToSegment(
  px: number,
  py: number,
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - a.x, py - a.y);
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

/** 命中容差（画布像素）：骨线只有 2px，6px 才够"手指级别的准"，又不至于一点一大片。 */
export const BONE_HIT = 6;

/**
 * 画布像素 → 最近的一根骨（`tolerance` 内）。
 *
 * 倒序遍历：后画的骨压在上面，和实例命中同一条优先级（`hitAll` 的约定）。
 * 这里必须与 `drawBones` 用同一份 `pixelOf`——否则"看得见的骨"和"点得中的骨"会是两条线。
 */
export function hitBone(
  stage: Stage,
  frame: FrameInfo,
  viewport: Viewport,
  x: number,
  y: number,
  opts?: { readonly tolerance?: number; readonly focus?: readonly string[] },
): BoneRef | null {
  const tolerance = opts?.tolerance ?? BONE_HIT;
  const focus = opts?.focus ?? [];
  let best: { ref: BoneRef; distance: number } | null = null;

  for (let index = frame.instances.length - 1; index >= 0; index -= 1) {
    const instance = frame.instances[index];
    if (instance === undefined) continue;
    if (focus.length > 0 && !focus.includes(instance.id)) continue;
    const proto = stage.prototypes.find((item) => item.kind === instance.proto);
    if (proto === undefined) continue;

    for (const stick of boneSticksOf(proto, instance.structure)) {
      const a = pixelOf(stage, frame, instance, stick.x1, stick.y1, viewport);
      const b = pixelOf(stage, frame, instance, stick.x2, stick.y2, viewport);
      const distance = distToSegment(x, y, a, b);
      if (distance > tolerance) continue;
      if (best === null || distance < best.distance) {
        best = { ref: { instance: instance.id, bone: stick.id }, distance };
      }
    }
  }
  return best === null ? null : best.ref;
}

/**
 * 一根骨的关节（起点）在画布上的位置——拖骨时绕它转（B7e）。
 * 找不到那个实例或那根骨返回 null：拖动请求来自旧一帧时会发生，不当作错误。
 */
export function jointOf(
  stage: Stage,
  frame: FrameInfo,
  viewport: Viewport,
  ref: BoneRef,
): { readonly x: number; readonly y: number } | null {
  const instance = frame.instances.find((item) => item.id === ref.instance);
  if (instance === undefined) return null;
  const proto = stage.prototypes.find((item) => item.kind === instance.proto);
  if (proto === undefined) return null;
  const stick = boneSticksOf(proto, instance.structure).find((item) => item.id === ref.bone);
  if (stick === undefined) return null;
  return pixelOf(stage, frame, instance, stick.x1, stick.y1, viewport);
}

/**
 * 一根骨的末端在画布上的位置（B8d3：拖末端改 `ang/len`）。
 *
 * 与 `jointOf` 成对：关节负责"转姿态"，末端负责"改结构"。两者都用 `pixelOf`，
 * 所以"看得见的末端"和"点得中的末端"是同一个点。
 */
export function tipOf(
  stage: Stage,
  frame: FrameInfo,
  viewport: Viewport,
  ref: BoneRef,
): { readonly x: number; readonly y: number } | null {
  const instance = frame.instances.find((item) => item.id === ref.instance);
  if (instance === undefined) return null;
  const proto = stage.prototypes.find((item) => item.kind === instance.proto);
  if (proto === undefined) return null;
  const stick = boneSticksOf(proto, instance.structure).find((item) => item.id === ref.bone);
  if (stick === undefined) return null;
  return pixelOf(stage, frame, instance, stick.x2, stick.y2, viewport);
}

/**
 * 拖动中的"松手会转到这里"：从关节到指针一条虚线 + 角度读数。
 *
 * 部件不跟着预览：姿态还没落盘，画布上先转部件就是在**显示一份不存在的画面**。
 * 骨与肉要一起动，只有等写盘回来那一下——这也是 draw 的口径（松手才提交）。
 */
export function drawAim(
  raster: Raster,
  joint: { readonly x: number; readonly y: number },
  pointer: { readonly x: number; readonly y: number },
  deg: number,
): void {
  raster.save();
  // 虚线：每段 6px、隔 5px（raster 只有 path，没有 setLineDash）
  const dx = pointer.x - joint.x;
  const dy = pointer.y - joint.y;
  const len = Math.hypot(dx, dy);
  if (len > 1) {
    const ux = dx / len;
    const uy = dy / len;
    for (let at = 0; at < len; at += 11) {
      const end = Math.min(len, at + 6);
      raster.path(`M ${joint.x + ux * at} ${joint.y + uy * at} L ${joint.x + ux * end} ${joint.y + uy * end}`, {
        stroke: BONE_ON,
        lineWidth: 1,
      });
    }
  }
  raster.rect(joint.x - JOINT, joint.y - JOINT, JOINT * 2, JOINT * 2, BONE_ON);
  raster.text(`${Math.round(deg)}°`, pointer.x + 10, pointer.y - 10, {
    align: 'left',
    font: '12px sans-serif',
    color: BONE_ON,
  });
  raster.restore();
}
