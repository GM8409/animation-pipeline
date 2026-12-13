// 骨端点的命中：姿态只认 joint，骨段只选中（draw 的 `hitBoneJointPick` 的简化版）。
import type { Stick } from '../../../runtime/bones.ts';
import { boneTreeOf } from '../../../runtime/bones.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';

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

export function hitBoneJoint(
  sticks: readonly Stick[],
  point: { x: number; y: number },
  tol: number,
): { readonly id: string; readonly which: 'origin' | 'end' } | null {
  let best: { readonly id: string; readonly which: 'origin' | 'end'; readonly d: number } | null = null;
  for (const stick of sticks) {
    const ends = [
      { which: 'origin' as const, x: stick.x1, y: stick.y1 },
      { which: 'end' as const, x: stick.x2, y: stick.y2 },
    ];
    for (const end of ends) {
      const d = Math.hypot(point.x - end.x, point.y - end.y);
      if (d <= tol && (best === null || d < best.d)) best = { id: stick.id, which: end.which, d };
    }
  }
  return best === null ? null : { id: best.id, which: best.which };
}
