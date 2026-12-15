// 坞壳：标题 28 + 折叠 + 一行摘要（UI v2 稿子 06 帧的 Dock）
//
// 折叠状态是**视图态**，放组件自己的 `useState` 是对的（arch-4 G7：useState 只许存视图态）。
// 它不进 store、不进文件——折起来这件事跟工程无关。
//
// UI v2 起两件事变了：
//   1. 标题行给一行 `summary`：折起来的时候还能读出"里面现在是什么"（稿子 04 的右栏三段靠它）；
//   2. 折叠态记进 localStorage（`ui.dock.<page>.<id>`）——"上次折起来的，这次还折着"。
// 每页各记各的：绘画台的"姿态"和剪辑页的"姿态"不是同一块。
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Empty } from '../atoms/Empty.tsx';

const storageKey = (page: string, id: string): string => `ui.dock.${page}.${id}`;

function readOpen(page: string, id: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(page, id)) !== '0';
  } catch {
    // file:// 或存储被禁时不许炸：读不到就默认展开
    return true;
  }
}

export interface DockFrameProps {
  readonly id: string;
  readonly title: string;
  /** 标题行右侧的一行摘要（折叠时也看得见）。 */
  readonly summary?: string;
  /** 空态文案；非空时只显示它，不挂子组件。 */
  readonly emptyHint?: string;
  /** 记忆键前缀：绘画台 `paint` / 剪辑页 `clip`。 */
  readonly page?: 'paint' | 'clip';
  readonly children?: ReactNode;
}

export function DockFrame({ id, title, summary, emptyHint, page = 'paint', children }: DockFrameProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => !readOpen(page, id));
  const toggle = (): void => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(storageKey(page, id), next ? '0' : '1');
    } catch {
      // 写不进就只活这一屏
    }
  };
  return (
    <section className={collapsed ? 'dock dock--closed' : 'dock'} data-dock={id} data-open={collapsed ? '0' : '1'}>
      <header className="dock__head" data-open={collapsed ? undefined : '1'} onClick={toggle}>
        <button
          type="button"
          className="dock__caret-btn"
          data-testid={`dock-${id}-toggle`}
          aria-expanded={!collapsed}
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
        >
          {collapsed ? '▸' : '▾'}
        </button>
        <strong>{title}</strong>
        {summary === undefined ? null : <span className="dock__sum">{summary}</span>}
      </header>
      {collapsed ? null : (
        <div className="dock__body">{emptyHint === undefined ? children : <Empty>{emptyHint}</Empty>}</div>
      )}
    </section>
  );
}