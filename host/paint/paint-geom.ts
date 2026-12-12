// B8e · 绘画台的几何：把"素材摆进画布"这件事只算一次
//
// 与 `canvas/view.ts` 分开：那边管"编排时人怎么看片子"（缩放/平移/命中实例），
// 这边只有一份 **static** 适配——素材没有时间轴，画布永远停在静息态。
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { boneTreeOf } from '../../runtime/bones.ts';
import type { Stick } from '../../runtime/bones.ts';

/** 素材局部坐标 → 画布像素：`p * scale + o`。 */export interface Fit {
  readonly scale: number;
  readonly ox: number;
  readonly oy: number;
}

/** 把素材包围盒居中塞进画布，四周留 6% 边。盒宽高为 0 时按 1 处理（空素材不炸）。 */
export function fitOf(box: Box, width: number, height: number): Fit {
  const w = box.w === 0 ? 1 : box.w;
  const h = box.h === 0 ? 1 : box.h;
  const scale = Math.min((width * 0.88) / w, (height * 0.88) / h);
  return {
    scale,
    ox: width / 2 - (box.x + box.w / 2) * scale,
    oy: height / 2 - (box.y + box.h / 2) * scale,
  };
}

/** 画布像素 → 素材局部坐标（命中的逆运算，与 `fitOf` 成对）。 */
export function toLocal(x: number, y: number, fit: Fit): { x: number; y: number } {
  return { x: (x - fit.ox) / fit.scale, y: (y - fit.oy) / fit.scale };
}

/** 点到最近一段骨的距离（像素）：零长的骨按圆点算。命中不了返回 null。 */
export function hitBone(sticks: readonly Stick[], point: { x: number; y: number }, tol: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const stick of sticks) {
    const d = segDist(point, stick);
    if (d <= tol && (best === null || d < best.d)) best = { id: stick.id, d };
  }
  return best === null ? null : best.id;
}

function segDist(point: { x: number; y: number }, stick: Stick): number {
  const dx = stick.x2 - stick.x1;
  const dy = stick.y2 - stick.y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(point.x - stick.x1, point.y - stick.y1);
  const t = Math.max(0, Math.min(1, ((point.x - stick.x1) * dx + (point.y - stick.y1) * dy) / len2));
  return Math.hypot(point.x - (stick.x1 + t * dx), point.y - (stick.y1 + t * dy));
}

/** 指针相对关节的角度（度，画布坐标系顺时针为正，与 `Bone.ang` 同向）。 */
export function angleAt(joint: { x: number; y: number }, point: { x: number; y: number }): number {
  return (Math.atan2(point.y - joint.y, point.x - joint.x) * 180) / Math.PI;
}

/**
 * 一根骨的父链世界角（度）：`Bone.ang` 是相对父骨的角度，指针量出来的是世界角，
 * 两者差一个"父链累计"。找不到骨时按 0（根骨）。
 */
export function parentWorldAng(proto: Prototype, bone: string): number {
  if (proto.engine !== 'fig') return 0;
  const nodes = boneTreeOf(proto);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let cursor = byId.get(bone)?.parent ?? null;
  let sum = 0;
  // 树的深度有限，但坏数据成环时别死循环：走满一圈就停。
  for (let guard = 0; cursor !== null && guard < nodes.length; guard += 1) {
    const node = byId.get(cursor);
    if (node === undefined) break;
    sum += node.ang;
    cursor = node.parent;
  }
  return sum;
}

/** 拖骨预览：只改这一根的 `ang`，其余原样。不改入参。 */
export function withAng(proto: FigProto, bone: string, ang: number): FigProto {
  return {
    ...proto,
    bones: proto.bones.map((item) => (item.id === bone ? { ...item, ang } : item)),
  };
}

type FigProto = Extract<Prototype, { engine: 'fig' }>;
