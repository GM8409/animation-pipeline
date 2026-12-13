// M3-10 日志：只读、只活在会话里（draw 的 `logMsg` + `#log`，不落工程、不进撤销）
//
// 入口只留一个 `push`：谁要记一条就调它。去重放在这里——状态栏文案每次渲染都重算，
// 原样塞进来会一行字刷出几百条。
import { useCallback, useRef, useState } from 'react';

export interface PaintLogEntry {
  readonly at: string;
  readonly text: string;
}

const MAX_ENTRIES = 200;

const clock = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
};

export function usePaintLog(): { readonly entries: readonly PaintLogEntry[]; readonly push: (text: string) => void } {
  const [entries, setEntries] = useState<readonly PaintLogEntry[]>([]);
  const last = useRef<string | null>(null);
  const push = useCallback((text: string): void => {
    const trimmed = text.trim();
    if (trimmed === '' || trimmed === last.current) return;
    last.current = trimmed;
    setEntries((prev) => [...prev.slice(-(MAX_ENTRIES - 1)), { at: clock(), text: trimmed }]);
  }, []);
  return { entries, push };
}
