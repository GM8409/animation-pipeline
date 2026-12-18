// 姿态的纯计算（runtime 中立出口：绘画台与剪辑区共用）：FK 拖拽增量、IK 链、CCD 解算。
//
// 姿态是 `{ 骨id: 增量度 }`：绘画台里只在会话中预览；剪辑区里由 ClipStage 接到静态骨姿态 / 关键帧 / 未落帧预览。
// 所有角度都以“原型局部坐标”为准（y 向下、顺时针为正，与 `Bone.ang` 同向）；画布屏幕坐标要先经
// `unprojectPoint` 退回原型局部坐标再进这里，避免实例旋转 / 缩放 / 画布视图带进拖拽角度。
import type { Prototype } from '../contract/schema/prototype.ts';
import { boneSticksOf } from './bones.ts';
import type { BoneNode, Stick } from './bones.ts';

const DEG = Math.PI / 180;

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** 指针相对支点的角度（度，画布坐标系顺时针为正，与 `Bone.ang` 同向）。 */
export function poseAngleAt(joint: { readonly x: number; readonly y: number }, point: { readonly x: number; readonly y: number }): number {
  return (Math.atan2(point.y - joint.y, point.x - joint.x) * 180) / Math.PI;
}

/** FK：从按下时的角度 `a0` 拖到 `a1`，在起始增量上累加（draw 的 `poseDragDelta`）。 */
export function poseAfterDrag(base: number, a0: number, a1: number): number {
  let da = a1 - a0;
  da = Math.atan2(Math.sin(da * DEG), Math.cos(da * DEG)) / DEG;
  return round4(base + da);
}

/** FK 一次局部坐标拖拽：支点是骨起点，`from` / `to` 是原型局部坐标里的指针位置。 */
export function poseAfterLocalDrag(
  base: number,
  pivot: { readonly x: number; readonly y: number },
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
): number {
  return poseAfterDrag(base, poseAngleAt(pivot, from), poseAngleAt(pivot, to));
}

/** 从一根骨沿唯一的子骨延伸；分叉或断头就停（draw 的 `setIkChain`）。 */
export function ikChainFrom(nodes: readonly BoneNode[], rootId: string): readonly string[] {
  const root = nodes.find((node) => node.id === rootId);
  if (root === undefined) return [];
  const chain = [root.id];
  const byParent = new Map<string, BoneNode[]>();
  for (const node of nodes) {
    if (node.parent === null) continue;
    const list = byParent.get(node.parent) ?? [];
    list.push(node);
    byParent.set(node.parent, list);
  }
  let current = root;
  for (let guard = 0; guard < nodes.length; guard += 1) {
    const kids = byParent.get(current.id) ?? [];
    if (kids.length !== 1) break;
    const next = kids[0]!;
    if (next.len <= 0) break;
    chain.push(next.id);
    current = next;
  }
  return chain.length >= 2 ? chain : [];
}

/**
 * 从链尾往回找唯一的单链祖先（自动 IK 用）：[根 ... 尾]；不成链返回空。
 * 只有真正的链尾（没有非零长子骨）才允许自动成链；拖中间骨不能把前缀误当成一条 IK 链。
 */
export function ikChainToTail(proto: Prototype, tailId: string): readonly string[] {
  if (proto.engine !== 'fig') return [];
  const tail = proto.bones.find((bone) => bone.id === tailId);
  if (tail === undefined) return [];
  if (proto.bones.some((bone) => bone.parent === tailId && bone.len > 0)) return [];
  const byId = new Map(proto.bones.map((bone) => [bone.id, { id: bone.id, parent: bone.parent }] as const));
  const children = new Map<string, string[]>();
  for (const bone of proto.bones) {
    if (bone.parent === null) continue;
    const list = children.get(bone.parent) ?? [];
    list.push(bone.id);
    children.set(bone.parent, list);
  }
  const chain: string[] = [tail.id];
  let cursor = { id: tail.id, parent: tail.parent };
  for (let guard = 0; guard < proto.bones.length; guard += 1) {
    if (cursor.parent === null) break;
    const siblings = children.get(cursor.parent) ?? [];
    if (siblings.length !== 1) break;
    const parent = byId.get(cursor.parent);
    if (parent === undefined) break;
    chain.unshift(parent.id);
    cursor = parent;
  }
  return chain.length >= 2 ? chain : [];
}

function stickOf(sticks: readonly Stick[], id: string): Stick | undefined {
  return sticks.find((item) => item.id === id);
}

/** 链末端拖到目标（原型局部坐标）：从链尾到链根逐根旋转，迭代两轮就足够 UI 手感。 */
export function solvePoseTo(
  proto: Prototype,
  pose: Readonly<Record<string, number>>,
  chain: readonly string[],
  target: { readonly x: number; readonly y: number },
): Record<string, number> {
  if (proto.engine !== 'fig' || chain.length < 2) return { ...pose };
  const cur: Record<string, number> = { ...pose };
  const last = chain[chain.length - 1]!;
  for (let iter = 0; iter < 16; iter += 1) {
    let sticks = boneSticksOf(proto, cur);
    const tip = stickOf(sticks, last);
    if (tip === undefined) break;
    if (Math.hypot(target.x - tip.x2, target.y - tip.y2) < 1e-4) break;
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      sticks = boneSticksOf(proto, cur);
      const stick = stickOf(sticks, chain[i]!);
      const end = stickOf(sticks, last);
      if (stick === undefined || end === undefined) continue;
      const want = Math.atan2(target.y - stick.y1, target.x - stick.x1);
      const now = Math.atan2(end.y2 - stick.y1, end.x2 - stick.x1);
      const da = Math.atan2(Math.sin(want - now), Math.cos(want - now)) / DEG;
      cur[chain[i]!] = round4((cur[chain[i]!] ?? 0) + da);
    }
  }
  return cur;
}