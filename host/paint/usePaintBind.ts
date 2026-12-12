// 对象态绑定拾取：点「绑定」，下一次点骨把选中部件挂上去。
import { useEffect, useState } from 'react';

export function usePaintBind(
  bind: (part: string, bone: string) => void,
  part: string | null,
  mode: 'object' | 'edit' | 'skeleton',
) {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); }, [mode, part]);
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
      if (part !== null) bind(part, bone);
      setOn(false);
    },
  };
}
