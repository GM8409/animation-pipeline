// 超级选择的命中：骨优先，其次按绘制顺序从**最底层**往上找第一个命中的部件。
//
// 普通对象选择走 `paint-canvas-down` 的倒序（最上层优先）；超级选择需要"穿透"，
// 所以这里直接吃 `figPartBoxes` 的底层→顶层顺序，从头找。
import type { Box } from '../../../contract/types.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import type { Stick } from '../../../runtime/bones.ts';
import { hitBone } from './paint-geom.ts';
import { hitBoneJoint } from './paint-bone-hit.ts';
import { inBox } from './paint-canvas-geom.ts';
import { hiddenPart, lockedPart } from './paint-canvas-down.ts';

export interface SuperHot {
  readonly part: string | null;
  readonly bone: string | null;
  /** 指针在素材世界坐标里的位置：空处十字丝与名称标签都用它。 */
  readonly x: number;
  readonly y: number;
}

export function superHitOf(
  point: { readonly x: number; readonly y: number },
  proto: CanvasProto,
  sticks: readonly Stick[],
  boxes: readonly { readonly id: string; readonly box: Box }[],
  scale: number,
): SuperHot {
  const joint = hitBoneJoint(sticks, point, 10 / scale);
  const bone = joint !== null ? joint.id : hitBone(sticks, point, 7 / scale);
  if (bone !== null) return { part: null, bone, x: point.x, y: point.y };
  const hit = boxes.find((item) => !lockedPart(proto, item.id) && !hiddenPart(proto, item.id) && inBox(point, item.box));
  return { part: hit?.id ?? null, bone: null, x: point.x, y: point.y };
}
