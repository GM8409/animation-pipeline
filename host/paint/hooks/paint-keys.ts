// 绘画台的键盘：Tab 对象↔编辑、Esc 逐级退、1/2/3 切点/边/面（draw 的键位），
// Ctrl/⌘+Z 撤销、Ctrl/⌘+Shift+Z 与 Ctrl+Y 重做（draw `keys.js` 的 UNDO / REDO）。
//
// 从 `PaintShell.tsx` 切出来，只为压 400 行硬线；它只吃回调，不读 store。
import { useEffect } from 'react';
import type { PaintEditSub } from '../canvas/paint-points.ts';

/** 素材页的三态：对象 / 编辑（点 / 边 / 面）/ 骨架。剪辑页的"三态"是活/冻结/产物，不是这套。 */
export type PaintMode = 'object' | 'edit' | 'skeleton';

/** 方向键 → 屏幕像素方向（draw `onArrow` 的同四个）。 */
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

export function usePaintKeys(
  mode: PaintMode,
  setMode: (next: PaintMode) => void,
  setBone: (bone: string | null) => void,
  onEscape?: () => void,
  setSub?: (next: PaintEditSub) => void,
  onDelete?: () => void,
  onUndo?: () => void,
  onRedo?: () => void,
  onNudge?: (dxPx: number, dyPx: number) => void,
): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.code === 'KeyZ') {
        event.preventDefault();
        (event.shiftKey ? onRedo : onUndo)?.();
        return;
      }
      if (mod && event.code === 'KeyY') {
        event.preventDefault();
        onRedo?.();
        return;
      }
      if (mode === 'object' && (event.code === 'Delete' || event.code === 'Backspace')) {
        onDelete?.();
        event.preventDefault();
        return;
      }
      if (event.code === 'Tab') {
        event.preventDefault();
        setMode(mode === 'object' ? 'edit' : 'object');
        return;
      }
      if (event.code === 'Digit1') {
        setMode('edit');
        setSub?.('point');
        return;
      }
      // 方向键微移（M3-08，draw `keys.js` 的 `onArrow`）：屏幕像素方向，步长由坞决定。
      const arrow = ARROWS[event.code];
      if (arrow !== undefined) {
        event.preventDefault();
        onNudge?.(arrow[0], arrow[1]);
        return;
      }
      if (mode === 'edit' && (event.code === 'Digit2' || event.code === 'Digit3')) {
        setSub?.(event.code === 'Digit2' ? 'edge' : 'face');
        return;
      }
      if (event.code === 'Escape') {
        setBone(null);
        setMode(mode === 'skeleton' ? 'edit' : 'object');
        onEscape?.();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [mode, setMode, setBone, onEscape, setSub, onDelete, onUndo, onRedo]);
}
