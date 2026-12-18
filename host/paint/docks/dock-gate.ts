// 坞的显隐闸门：`DockFrame` 自己不去问"我该不该在"，只往上问这一层。
//
// 这样 15 张 dock 卡片一个都不用改（`ObjectDocks` / `EditDocks` / `SkeletonPanels` 里的
// `if (edit) / if (skeleton)` 只决定"这个态下这张卡有没有内容"，显隐归注册表）。
// 剪辑页没有 Provider，`useDockGate()` 拿到 null，行为与本层引入前完全一致（恒显示）。
import { createContext, useContext } from 'react';
import type { PaintDockId } from './dock-layout.ts';

export interface DockGate {
  readonly isOpen: (id: PaintDockId) => boolean;
  readonly toggle: (id: PaintDockId) => void;
  /** 坞头 × ：关掉这张卡（之后从「视图」菜单还能勾回来）。 */
  readonly close: (id: PaintDockId) => void;
}

export const DockGateContext = createContext<DockGate | null>(null);

export const useDockGate = (): DockGate | null => useContext(DockGateContext);