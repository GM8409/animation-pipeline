// 对象态绑定拾取：点「绑定」，下一次点骨把**选中集里所有部件**挂上去（draw 的 selBindBtn 同一入口）。
import { useEffect, useState } from 'react';

export function usePaintBind(
  bind: (parts: readonly string[], bone: string) => void,
  selParts: readonly string[],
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
    toggle: (): void => setOn((prev) => !prev),
    pick: (bone: string): void => {
      if (parts.length > 0) bind(parts, bone);
      setOn(false);
    },
  };
}
