// 姿态的纯计算：FK 拖拽增量、IK 链、CCD 解算。
//
// 姿态是 `{ 骨id: 增量度 }`，只活在绘画台的骨架态；不写 `proto.json`，也不进剪辑。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
import type { BoneNode, Stick } from '../../../runtime/bones.ts';

const DEG = Math.PI / 180;

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** FK：从按下时的角度 `a0` 拖到 `a1`，在起始增量上累加（draw 的 `poseDragDelta`）。 */
export function poseAfterDrag(base: number, a0: number, a1: number): number {
  let da = a1 - a0;
  da = Math.atan2(Math.sin(da * DEG), Math.cos(da * DEG)) / DEG;
  return round4(base + da);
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

function stickOf(sticks: readonly Stick[], id: string): Stick | undefined {
  return sticks.find((item) => item.id === id);
}

/** 链末端拖到 target：从链尾到链根逐根旋转，迭代两轮就足够 UI 手感。 */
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
