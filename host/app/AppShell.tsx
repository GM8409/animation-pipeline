// B3b · 壳：四态分派 + 键盘；就绪后的整棵树交给 `Editor.tsx`
//
// 2026-12-13：剪辑页只保留“空格播放/暂停”。Tab / Esc / 1/2/3 是绘画台的三态与编辑子面，
// 不属于剪辑页；这里不再转发模式快捷键。
import { useEffect } from 'react';
import { clipAt } from '../../runtime/render.ts';
import { dispatchSession } from './commands.ts';
import { EarlyShell } from './EarlyShell.tsx';
import { Editor } from './Editor.tsx';
import { useShell } from './hooks/useShell.ts';
import type { Shell } from './hooks/useShell.ts';

export function AppShell() {
  const shell = useShell();
  useKeys(shell, () => void shell.undo.undo());
  if (shell.state.root === null || shell.state.loading || shell.state.error !== null) {
    return <EarlyShell state={shell.state} />;
  }
  return <Editor shell={shell} />;
}

/**
 * 空格播放/暂停、Ctrl/⌘+Z 撤销上一次写盘、Delete/Backspace 删掉选中的那一块、
 * 方向键微移选中的实例（Shift = 10 像素）。
 *
 * 都与按钮同源：播放走 `dispatchSession`、撤销走同一个 `undo`、删块走 `edits.remove`、
 * 位移走拖动那条 `commitInstance`。删块只在"选中了一块"时生效——没选中时按 Delete 不该动任何东西
 * （画布上的实例删除走属性坞的按钮）。
 */
function useKeys(shell: Shell, onUndo: () => void): void {
  const { playing, bid, stage, t, edits, nudge } = shell;
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
        event.preventDefault();
        onUndo();
        return;
      }
      if ((event.code === 'Delete' || event.code === 'Backspace') && bid !== null) {
        event.preventDefault();
        if (stage !== null) {
          const clipId = clipAt(stage, t).clip.id;
          void edits.remove(clipId, bid);
          dispatchSession({ k: 'select.bid', bid: null });
        }
        return;
      }
      // 方向键微移：画布上小实例很难一次拖准，键盘一步一次写盘、一层撤销。
      const step = event.shiftKey ? 10 : 1;
      const arrows: Readonly<Record<string, readonly [number, number]>> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const delta = arrows[event.code];
      if (delta !== undefined) {
        event.preventDefault();
        nudge(delta[0], delta[1]);
        return;
      }
      if (event.code !== 'Space') return;
      event.preventDefault();
      dispatchSession({ k: playing ? 'pause' : 'play' });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [playing, bid, stage, t, edits, onUndo, nudge]);
}

