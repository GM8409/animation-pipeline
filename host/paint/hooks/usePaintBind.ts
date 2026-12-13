// 对象态绑定入口（draw 的 `beginBind`）：实例 + 骨都选中 → 直接绑；只选实例 → 下一次点骨。
//
// 多骨只在“同一条骨链”成立（`chainOrderOf` 判，分属两支整批拒）；这里只负责把两根以上
// 一起递下去，拓扑与权重由 runtime 决定。
import { useEffect, useState } from 'react';

export function usePaintBind(
  bind: (parts: readonly string[], bones: readonly string[] | null) => void,
  selParts: readonly string[],
  selBones: readonly string[],
  part: string | null,
  mode: 'object' | 'edit' | 'skeleton',
) {
  const parts = selParts.length > 0 ? selParts : part === null ? [] : [part];
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); }, [mode, parts.join(',')]);
  useEffect(() => {
    if (!on) return undefined;
    const off = (event: KeyboardEvent): void => { if (event.key === 'Escape') setOn(false); };
    window.addEventListener('keydown', off);
    return () => window.removeEventListener('keydown', off);
  }, [on]);
  return {
    on,
    /** draw 的 beginBind：骨和实例都已选 → 立即绑定，不进拾取态。 */
    toggle: (): void => {
      if (parts.length > 0 && selBones.length > 0) bind(parts, selBones);
      else setOn((prev) => !prev);
    },
    pick: (bone: string): void => {
      if (parts.length > 0) bind(parts, [bone]);
      setOn(false);
    },
  };
}
