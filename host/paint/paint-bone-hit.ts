// 骨端点的命中：姿态只认 joint，骨段只选中（draw 的 `hitBoneJointPick` 的简化版）。
import type { Stick } from '../../runtime/bones.ts';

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
