// 绘画台的版面状态（UI v2）：素材树开合（Ctrl+B，记住）+ 检查器宽度（拖左缘，记住）。
//
// 为什么单独一个文件：`usePaintState` 已经贴着函数 80 行硬线，版面这两个状态又都是**视图态**
// （arch-4 G7：useState 只许存视图态），和工程数据无关，不该混进那包 props 里。
// 两处都写 localStorage：用户"调过一次版面，下次打开还是这样"才算数（刷新即忘等于没做）。
import { useCallback, useEffect, useRef, useState } from 'react';

const TREE_KEY = 'anim.paint.tree';
const DOCK_W_KEY = 'anim.paint.dockW';
const SIDE_W_KEY = 'anim.paint.sideW';
/** 绘画唯一左侧栏宽度：默认 292（与 draw 副栏一致）；拖到 240 就停、不触发收起，最宽 640。 */
const SIDE_W_DEFAULT = 292;
const SIDE_W_MIN = 240;
const SIDE_W_MAX = 640;
/** 检查器宽度：稿子里 300 默认、最多拖到 360；下限给到 260（再窄 Field label 那列就挤没了）。 */
export const DOCK_W_MIN = 260;
export const DOCK_W_MAX = 360;
const DOCK_W_DEFAULT = 300;

function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // file:// / 存储被禁时读不到就退回默认态，不许因此白屏
    return null;
  }
}

function writeKey(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 写不进就只活这一屏，不影响本次交互
  }
}

export interface PaintTreeState {
  readonly open: boolean;
  readonly setOpen: (next: boolean) => void;
  /** Ctrl+B 与底栏「收起」同一条。 */
  readonly toggle: () => void;
}

/**
 * 素材树开合：默认展开；`Ctrl/⌘+B` 切换（draw 的快捷键口径），刷新后记得上次的态。
 * 键位只在没有焦点在输入框里时生效——面板里正打字时按 Ctrl+B 不该把树收走。
 */
export function usePaintTree(): PaintTreeState {
  const [open, setOpen] = useState<boolean>(() => readKey(TREE_KEY) !== '0');
  const toggle = useCallback(() => setOpen((prev) => !prev), []);
  useEffect(() => {
    writeKey(TREE_KEY, open ? '1' : '0');
  }, [open]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyB') return;
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      event.preventDefault();
      toggle();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [toggle]);
  return { open, setOpen, toggle };
}

export interface PaintDockWidth {
  readonly width: number;
  readonly dragging: boolean;
  /** 挂到检查器左缘那条 6px 把手上。 */
  readonly onGripDown: (event: React.PointerEvent<HTMLElement>) => void;
}

const clamp = (value: number): number => Math.min(DOCK_W_MAX, Math.max(DOCK_W_MIN, Math.round(value)));

/**
 * 检查器宽度：拖左缘把守（往左拖变宽）。拖动过程只改本地 state，松手才落盘一次——
 * 每帧写 localStorage 会在 60fps 下卡手。
 */
export function useDockWidth(): PaintDockWidth {
  const [width, setWidth] = useState<number>(() => {
    const raw = readKey(DOCK_W_KEY);
    const parsed = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(parsed) ? clamp(parsed) : DOCK_W_DEFAULT;
  });
  const [dragging, setDragging] = useState(false);
  const latest = useRef(width);
  latest.current = width;
  const onGripDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startW = latest.current;
    setDragging(true);
    const move = (next: PointerEvent): void => setWidth(clamp(startW - (next.clientX - startX)));
    const up = (): void => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      setDragging(false);
      writeKey(DOCK_W_KEY, String(latest.current));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }, []);
  return { width, dragging, onGripDown };
}

const clampSide = (value: number): number => Math.min(SIDE_W_MAX, Math.max(SIDE_W_MIN, Math.round(value)));

/**
 * 绘画左侧栏宽度：拖右缘把手往右变宽、往左变窄；夹在 240–640，到最小宽度就停（不靠拖边收起）。
 * 拖动过程只改本地 state，松手才写 localStorage 一次；宽度最后用闭包里的 current 落盘，不赌 React 重渲染时序。
 */
export function usePaintSideWidth() {
  const [width, setWidth] = useState<number>(() => {
    const raw = readKey(SIDE_W_KEY);
    const parsed = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(parsed) ? clampSide(parsed) : SIDE_W_DEFAULT;
  });
  const [dragging, setDragging] = useState(false);
  const latest = useRef(width);
  latest.current = width;
  const onGripDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startW = latest.current;
    let current = startW;
    setDragging(true);
    const move = (next: PointerEvent): void => {
      current = clampSide(startW + (next.clientX - startX));
      setWidth(current);
    };
    const up = (): void => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      setDragging(false);
      writeKey(SIDE_W_KEY, String(current));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }, []);
  return { width, dragging, onGripDown };
}