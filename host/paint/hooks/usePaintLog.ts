// M3-10 日志：只读、只活在会话里（draw 的 `logMsg` + `#log`，不落工程、不进撤销）
//
// 入口只留一个 `push`：谁要记一条就调它。状态栏只在文案变化时调用 effect，所以不需要去重/截断；
// 失败句自动带 `bad` 标记（视觉上标红，对齐 draw 的 `.log .bad`）。
import { useCallback, useState } from 'react';

export interface PaintLogEntry {
  readonly at: string;
  readonly text: string;
  /** 失败 / 拒绝类消息（dock CSS `.log .bad`）。 */
  readonly bad?: boolean;
}

const clock = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
};

const looksBad = (text: string): boolean => /失败|没写进去|没有原型|没有可|拒绝|不可|无法|不能|不足|先选|找不到/.test(text);

export function usePaintLog(): { readonly entries: readonly PaintLogEntry[]; readonly push: (text: string, bad?: boolean) => void } {
  const [entries, setEntries] = useState<readonly PaintLogEntry[]>([]);
  const push = useCallback((text: string, bad?: boolean): void => {
    const trimmed = text.trim();
    if (trimmed === '') return;
    const entry: PaintLogEntry = { at: clock(), text: trimmed, ...((bad ?? looksBad(trimmed)) ? { bad: true } : {}) };
    setEntries((prev) => [...prev, entry]);
  }, []);
  return { entries, push };
}
