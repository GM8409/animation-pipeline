// UI v2 · Dock：标题 28 + 折叠 + 一行摘要；persistKey 给了就按"页 + 态"记 localStorage
import { useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from '../../store/storage.ts';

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
  const raw = readStorage(storageKey(persistKey, id));
  return raw === null ? fallback : raw === '1';
}

export function Dock({ id, title, summary, defaultOpen = true, persistKey, children }: DockProps) {
  const [open, setOpen] = useState<boolean>(() => readOpen(persistKey, id, defaultOpen));

  const toggle = (): void => {
    const next = !open;
    setOpen(next);
    if (persistKey === undefined) return;
    writeStorage(storageKey(persistKey, id), next ? '1' : '0');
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
