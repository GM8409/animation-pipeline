// UI v2 · Dock：标题 28 + 折叠 + 一行摘要；persistKey 给了就按"页 + 态"记 localStorage
import { useState, type ReactNode } from 'react';

export interface DockProps {
  readonly id: string;
  readonly title: string;
  readonly summary?: string;
  readonly defaultOpen?: boolean;
  readonly persistKey?: string;
  readonly children: ReactNode;
}

const storageKey = (persistKey: string, id: string): string => `ui.dock.${persistKey}.${id}`;

function readOpen(persistKey: string | undefined, id: string, fallback: boolean): boolean {
  if (persistKey === undefined) return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey(persistKey, id));
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    // file:// 或存储被禁时不许炸：读不到就退回默认态
    return fallback;
  }
}

export function Dock({ id, title, summary, defaultOpen = true, persistKey, children }: DockProps) {
  const [open, setOpen] = useState<boolean>(() => readOpen(persistKey, id, defaultOpen));

  const toggle = (): void => {
    const next = !open;
    setOpen(next);
    if (persistKey === undefined) return;
    try {
      window.localStorage.setItem(storageKey(persistKey, id), next ? '1' : '0');
    } catch {
      // 写不进就退化成本地 state，不影响本次开合
    }
  };

  return (
    <section className={open ? 'dock' : 'dock dock--closed'}>
      <header className="dock__head" data-open={open ? '1' : undefined} onClick={toggle}>
        <span className="dock__caret" />
        {title}
        {summary === undefined ? null : <span className="dock__sum">{summary}</span>}
      </header>
      <div className="dock__body">{children}</div>
    </section>
  );
}
