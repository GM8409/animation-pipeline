// 参数打包：把 `usePaintState` 里的 7 个值收成一行调用，避免主 hook 超行。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { PaintActionState, PaintMode } from '../ops/paint-policy.ts';
import type { PaintEditSub } from '../canvas/paint-points.ts';
import { usePaintWeight } from './usePaintWeight.ts';
import type { PaintWeightHandle } from './usePaintWeight.ts';

export function usePaintWeightFor(
  proto: Prototype | null,
  kind: string | null,
  bone: string | null,
  mode: PaintMode,
  editSub: PaintEditSub,
  action: PaintActionState,
  edit: (target: string, change: BoneEdit) => Promise<boolean>,
): PaintWeightHandle {
  return usePaintWeight({ proto, kind, bone, mode, editSub, action, edit });
}
