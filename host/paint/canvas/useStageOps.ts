// 对象态右键菜单的位置与开关（P2：从 `PaintStage.tsx` 切出）。
//
// 三个"谁走谁关"的规矩都在这：离开对象态就关；进绑定拾取 / 超级拾取就关；
// 超级拾取态按 Esc 只关拾取（捕获阶段拦下，不让别的快捷键顺带吃到）。
import { useCallback, useEffect, useState } from 'react';

export type StageOps = {
  readonly at: { readonly x: number; readonly y: number } | null;
  readonly open: (event: { preventDefault: () => void; clientX: number; clientY: number; currentTarget: Element }) => void;
  readonly close: () => void;
};

export function useStageOps({
  objectMode,
  width,
  height,
  bindPick,
  superPick,
  onSuperPick,
}: {
  readonly objectMode: boolean;
  readonly width: number;
  readonly height: number;
  readonly bindPick: boolean;
  readonly superPick: boolean;
  readonly onSuperPick: (on: boolean) => void;
}): StageOps {
  const [at, setAt] = useState<{ readonly x: number; readonly y: number } | null>(null);

  useEffect(() => {
    if (!objectMode) setAt(null);
  }, [objectMode]);
  useEffect(() => {
    if (!objectMode) onSuperPick(false);
  }, [objectMode, onSuperPick]);
  useEffect(() => {
    if (bindPick) onSuperPick(false);
  }, [bindPick, onSuperPick]);
  useEffect(() => {
    if (!superPick) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onSuperPick(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [superPick, onSuperPick]);

  // `open` / `close` 的身份要稳：`close` 每次渲染换新函数的话，菜单里那个 Esc 监听
  // 就会在真键盘下被"派发中摘掉监听器"吃掉（见 `PaintOpsMenu` 的注释）。
  const close = useCallback(() => setAt(null), []);
  const open = useCallback(
    (event: { preventDefault: () => void; clientX: number; clientY: number; currentTarget: Element }) => {
      event.preventDefault();
      if (superPick) {
        onSuperPick(false);
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      setAt({
        x: Math.max(4, Math.min(event.clientX - rect.left, width - 180)),
        y: Math.max(4, Math.min(event.clientY - rect.top, height - 230)),
      });
    },
    [superPick, onSuperPick, width, height],
  );

  return { at, open, close };
}
