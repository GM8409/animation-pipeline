// 骨链创建的宿主状态：只记“待定点数”和两把钥匙，不在这里画、也不在这里改 proto。
//
// 点和预览归 `usePaintCreate`（它知道指针与骨局部坐标）；这里只负责：
// 待定点数给创建坞亮「完成 / 取消」，完成后把整条链交给 `bones.edit({k:'chain'})`。
import { useState } from 'react';
import type { BoneEditHandle } from '../../app/hooks/useBoneEdit.ts';

export function usePaintBoneChain(
  bones: BoneEditHandle,
  base: { readonly current: string | null },
  onBone: (bone: string) => void,
) {
  const [count, setCount] = useState(0);
  const [finishKey, setFinishKey] = useState(0);
  const [cancelKey, setCancelKey] = useState(0);

  const draft = (points: readonly (readonly [number, number])[]): void => {
    if (base.current !== null) {
      void bones.editResult(base.current, { k: 'chain', points }).then((result) => {
        if (result.ok && result.bone !== null) onBone(result.bone);
      });
    }
    setCount(0);
  };
  const addRoot = (): Promise<boolean> => {
    if (base.current === null) return Promise.resolve(false);
    return bones.editResult(base.current, { k: 'root' }).then((result) => {
      if (result.ok && result.bone !== null) onBone(result.bone);
      return result.ok;
    });
  };

  return {
    count,
    finishKey,
    cancelKey,
    onCount: setCount,
    draft,
    addRoot,
    finish: () => setFinishKey((n) => n + 1),
    cancel: () => setCancelKey((n) => n + 1),
  };
}
