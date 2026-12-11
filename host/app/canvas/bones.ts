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
import type { BoneRef } from '../session.ts';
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
 * 画这一帧所有 fig 实例的骨链。
 *
 * `picked` 是当前选中的骨名：它们换成亮黄并加粗——骨是"一根一根"的，选中必须能落到单根上，
 * 而不是整只实例发亮。零长的骨（如 demo 的 `root`）不画线段、只留关节方块。
 */
export function drawBones(
  raster: Raster,
  stage: Stage,
  frame: FrameInfo,
  viewport: Viewport,
  picked: readonly BoneRef[],
): void {
  raster.save();
  for (const instance of frame.instances) {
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
  tolerance = BONE_HIT,
): BoneRef | null {
  let best: { ref: BoneRef; distance: number } | null = null;

  for (let index = frame.instances.length - 1; index >= 0; index -= 1) {
    const instance = frame.instances[index];
    if (instance === undefined) continue;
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
