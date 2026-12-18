// 姿态的 IK 链（draw `project.skeleton.ik`）：随素材原型落盘（`proto.ik`），不是仅会话态。
import type { FigProto } from '../../../contract/schema/fig.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import { ikChainFrom } from '../ops/paint-pose.ts';

export interface PaintIkValue {
  readonly chain: readonly string[];
  readonly enabled: boolean;
}

export function usePaintIk(
  proto: FigProto | null,
  tree: readonly BoneNode[],
  bone: string | null,
  write: (next: PaintIkValue | null) => void,
) {
  const stored = proto?.ik;
  const ik = stored?.chain ?? null;
  const ikOn = stored?.enabled !== false;
  const setIkChain = (): void => {
    if (bone === null) return;
    const chain = ikChainFrom(tree, bone);
    if (chain.length < 2) return;
    write({ chain, enabled: true });
  };
  const clearIk = (): void => {
    if (ik !== null) write(null);
  };
  const toggleIk = (): void => {
    if (ik === null) return;
    write({ chain: ik, enabled: !ikOn });
  };
  return { ik, ikOn, setIkChain, clearIk, toggleIk };
}