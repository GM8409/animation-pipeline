// 剪辑页的坞显隐注册表（2026-12-17）。
//
// 剪辑页浮在画布上的三块：属性（props）、姿态通道（pose）、时间轴（timeline）。
// 和绘画台不同，这里没有"事件唤出"——三块默认都开着，用户可以点坞头 × 关掉任意一块，
// 再从左上的「视图」按钮菜单里勾回来；「全部收起」一次关掉三块。
// 不落 localStorage：每次进来回到默认全开，避免上次关过找不到。
import { useCallback, useState } from 'react';

export type ClipDockId = 'props' | 'pose' | 'timeline';

export const CLIP_DOCK_MENU: readonly { readonly id: ClipDockId; readonly label: string }[] = [
  { id: 'props', label: '属性' },
  { id: 'pose', label: '姿态通道' },
  { id: 'timeline', label: '时间轴' },
];

const INITIAL: readonly ClipDockId[] = ['props', 'pose', 'timeline'];

export interface ClipDockLayout {
  readonly isOpen: (id: ClipDockId) => boolean;
  readonly open: (id: ClipDockId) => void;
  readonly close: (id: ClipDockId) => void;
  readonly toggle: (id: ClipDockId) => void;
  readonly closeAll: () => void;
  readonly openIds: readonly ClipDockId[];
}

export function useClipDockLayout(): ClipDockLayout {
  const [ids, setIds] = useState<readonly ClipDockId[]>(INITIAL);
  const open = useCallback((id: ClipDockId) => {
    setIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);
  const close = useCallback((id: ClipDockId) => {
    setIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : prev));
  }, []);
  const toggle = useCallback((id: ClipDockId) => {
    setIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);
  const closeAll = useCallback(() => setIds([]), []);
  const isOpen = useCallback((id: ClipDockId) => ids.includes(id), [ids]);
  return { isOpen, open, close, toggle, closeAll, openIds: ids };
}