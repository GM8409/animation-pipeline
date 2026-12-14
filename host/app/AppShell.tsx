// B3b · 壳：四态分派 + 键盘；就绪后的整棵树交给 `Editor.tsx`
//
// 2026-12-13：剪辑页只保留“空格播放/暂停”。Tab / Esc / 1/2/3 是绘画台的三态与编辑子面，
// 不属于剪辑页；这里不再转发模式快捷键。
import { useEffect } from 'react';
import { dispatchSession } from './commands.ts';
import { EarlyShell } from './EarlyShell.tsx';
import { Editor } from './Editor.tsx';
import { useShell } from './hooks/useShell.ts';

export function AppShell() {
  const shell = useShell();
  useKeys(shell.playing, () => void shell.undo.undo());
  if (shell.state.root === null || shell.state.loading || shell.state.error !== null) {
    return <EarlyShell state={shell.state} />;
  }
  return <Editor shell={shell} />;
}

/** 空格播放/暂停、Ctrl/⌘+Z 撤销上一次写盘；与按钮同源，都走 `dispatchSession` / 同一个 undo。 */
function useKeys(playing: boolean, onUndo: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
        event.preventDefault();
        onUndo();
        return;
      }
      if (event.code !== 'Space') return;
      event.preventDefault();
      dispatchSession({ k: playing ? 'pause' : 'play' });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [playing, onUndo]);
}
