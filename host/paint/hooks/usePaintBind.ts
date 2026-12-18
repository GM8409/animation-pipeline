// 对象态绑定入口（draw 的 `beginBind`）：实例 + 骨都选中 → 直接绑；
// 只选实例 → 进「点骨」拾取；只选骨 → 进「点实例」拾取。
//
// 拾取态捕获进入时的选择集（draw 的 `bindPick = {bones} / {shapes}`），
// 拾取过程中画布上的选择变化不影响“把谁绑上去”，也不因此退出拾取；
// 只有切模式才退出。
import { useEffect, useState } from 'react';

/** 绑定拾取态：null = 没在拾取；'bone'/'part' = 实例↔骨绑定；'relChild'/'relParent' = 换父骨拾取。 */
export type BindPick = 'bone' | 'part' | 'relChild' | 'relParent' | null;

interface Captured {
  readonly parts: readonly string[];
  readonly bones: readonly string[];
  /** 换父骨拾取的锚点骨：绑定子骨 = 父骨；绑定父骨 = 子骨。 */
  readonly relBone?: string | null;
}

export function usePaintBind(
  bind: (parts: readonly string[], bones: readonly string[] | null) => void,
  selParts: readonly string[],
  selBones: readonly string[],
  part: string | null,
  mode: 'object' | 'edit' | 'skeleton',
  reparent?: (bones: readonly string[], parent: string) => void,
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
    // draw 的 toggleBindPick：已在拾取就取消（原来只看选择集，再点只会重走 beginBind，退不出拾取态）。
    if (on !== null) { setOn(null); return; }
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
  /** 点到骨：换父骨走 reparent；普通绑定把进入时捕获的实例挂上去，收尾退出。 */
  const pickBone = (bone: string): void => {
    if (on === 'relChild') {
      if (captured.relBone != null && bone !== captured.relBone) reparent?.([bone], captured.relBone);
      return;
    }
    if (on === 'relParent') {
      if (captured.relBone != null && bone !== captured.relBone) reparent?.([captured.relBone], bone);
      setOn(null);
      return;
    }
    if (captured.parts.length > 0) bind(captured.parts, [bone]);
    setOn(null);
  };
  /** 点到实例：把进入时捕获的骨挂上去，收尾退出。 */
  const pickPart = (partId: string): void => {
    if (captured.bones.length > 0) bind([partId], captured.bones);
    setOn(null);
  };
  /** 换父骨拾取入口（draw 的 toggleRelPick）：子骨可连点多次，父骨点一次即收工。 */
  const toggleRel = (kind: 'child' | 'parent', boneId: string | null): void => {
    const next: BindPick = kind === 'child' ? 'relChild' : 'relParent';
    if (on === next) { setOn(null); return; }
    if (mode !== 'object' || boneId === null) return;
    setCaptured({ parts: [], bones: [boneId], relBone: boneId });
    setOn(next);
  };
  return { on, mode: on, toggle, toggleRel, cancel, pickBone, pickPart };
}
