// 姿态的 IK 链只活在素材页会话里：不写素材、不写工程。
import { useEffect, useState } from 'react';
import type { BoneNode } from '../../../runtime/bones.ts';
import { ikChainFrom } from '../ops/paint-pose.ts';

export function usePaintIk(tree: readonly BoneNode[], bone: string | null, kind: string | null) {
  const [ik, setIk] = useState<readonly string[] | null>(null);
  const [ikOn, setIkOn] = useState(true);
  const setIkChain = (): void => {
    if (bone === null) return;
    const chain = ikChainFrom(tree, bone);
    if (chain.length < 2) return;
    setIk(chain);
    setIkOn(true);
  };
  const clearIk = (): void => { setIk(null); setIkOn(true); };
  const toggleIk = (): void => setIkOn((on) => !on);
  useEffect(() => { setIk(null); setIkOn(true); }, [kind]);
  return { ik, ikOn, setIkChain, clearIk, toggleIk };
}
