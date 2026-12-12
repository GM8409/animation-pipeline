// B3b · 壳：四态分派 + 键盘；就绪后的整棵树交给 `Editor.tsx`
//
// F11-1 之后壳被拆成三段（`check-size` 的函数 80 行硬线逼出来的，不是为拆而拆）：
//   `hooks/useShell.ts` 取数（store / stage / 各命令）→ `Editor.tsx` 落结果 → 这里只留分派与键盘。
// **不许在这里读写工程数据**：改数值是坞的事，走 `postOp` 那条路；这里连那个函数都不 import。
import { useEffect } from 'react';
import { dispatchSession } from './commands.ts';
import { EarlyShell } from './EarlyShell.tsx';
import { Editor } from './Editor.tsx';
import { useShell } from './hooks/useShell.ts';

export function AppShell() {
  const shell = useShell();
  useKeys(shell.playing);
  if (shell.state.root === null || shell.state.loading || shell.state.error !== null) {
    return <EarlyShell state={shell.state} />;
  }
  return <Editor shell={shell} />;
}

/**
 * 空格播放/暂停 + 模式快捷键（draw 的 Tab / Esc / 1 2 3，见 `draw-interact.md` §10）。
 * 快捷键与按钮同源：都走 `dispatchSession`，不是两套逻辑。
 */
function useKeys(playing: boolean): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        dispatchSession({ k: playing ? 'pause' : 'play' });
        return;
      }
      const map: Record<string, 'tab' | 'escape' | '1' | '2' | '3'> = {
        Tab: 'tab',
        Escape: 'escape',
        Digit1: '1',
        Digit2: '2',
        Digit3: '3',
      };
      const key = map[event.code];
      if (key === undefined) return;
      event.preventDefault();
      dispatchSession({ k: 'key', key });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [playing]);
}
