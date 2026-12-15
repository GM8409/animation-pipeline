// 对象态绑定入口（draw 的 `beginBind`）：实例 + 骨都选中 → 直接绑；
// 只选实例 → 进「点骨」拾取；只选骨 → 进「点实例」拾取。
//
// 拾取态捕获进入时的选择集（draw 的 `bindPick = {bones} / {shapes}`），
// 拾取过程中画布上的选择变化不影响“把谁绑上去”，也不因此退出拾取；
// 只有切模式才退出。
import { useEffect, useState } from 'react';

/** 绑定拾取态：null = 没在拾取；'bone' = 等点骨架上的骨；'part' = 等点画布上的实例。 */
export type BindPick = 'bone' | 'part' | null;

interface Captured {
  readonly parts: readonly string[];
  readonly bones: readonly string[];
}

export function usePaintBind(
  bind: (parts: readonly string[], bones: readonly string[] | null) => void,
  selParts: readonly string[],
  selBones: readonly string[],
  part: string | null,
  mode: 'object' | 'edit' | 'skeleton',
) {
  const parts = selParts.length > 0 ? selParts : part === null ? [] : [part];
  const [on, setOn] = useState<BindPick>(null);
  const [captured, setCaptured] = useState<Captured>({ parts: [], bones: [] });
  // 切模式就退出拾取：目标的语义已经变了。拾取过程中的选择变化不动捕获集。
  useEffect(() => { setOn(null); }, [mode]);
  useEffect(() => {
    if (on === null) return undefined;
    const off = (event: KeyboardEvent): void => { if (event.key === 'Escape') setOn(null); };
    window.addEventListener('keydown', off);
    return () => window.removeEventListener('keydown', off);
  }, [on]);

  const cancel = (): void => setOn(null);

  /** draw 的 beginBind：骨和实例都已选 → 立即绑定，不进拾取态。 */
  const toggle = (): void => {
    if (parts.length > 0 && selBones.length > 0) {
      bind(parts, selBones);
      return;
    }
    if (parts.length > 0) {
      setCaptured({ parts: [...parts], bones: [] });
      setOn('bone');
      return;
    }
    if (selBones.length > 0) {
      setCaptured({ parts: [], bones: [...selBones] });
      setOn('part');
      return;
    }
  };
  /** 点到骨：把进入时捕获的实例挂上去，收尾退出。 */
  const pickBone = (bone: string): void => {
    if (captured.parts.length > 0) bind(captured.parts, [bone]);
    setOn(null);
  };
  /** 点到实例：把进入时捕获的骨挂上去，收尾退出。 */
  const pickPart = (partId: string): void => {
    if (captured.bones.length > 0) bind([partId], captured.bones);
    setOn(null);
  };
  return { on, mode: on, toggle, cancel, pickBone, pickPart };
}
