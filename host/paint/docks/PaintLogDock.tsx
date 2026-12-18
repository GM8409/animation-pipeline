// M3-10 日志坞：draw 的 `#log`（只读、追加、自动滚到底）
//
// 不提供清空按钮：draw 也没有——它是"这一次会话干了什么"的流水，清空等于抹证据。
import { useEffect, useRef } from 'react';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintLogEntry } from '../hooks/usePaintLog.ts';

export function PaintLogDock({ entries }: { readonly entries: readonly PaintLogEntry[] }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
  }, [entries.length]);
  return (
    <DockFrame id="log" title="日志">
      {/* draw 的 `#dock-log` 里就是一个裸 `<div class="log">`（part-lab.css 已有 .log / .log .bad 样式）。 */}
      <div
        ref={box}
        className="log"
        data-testid="paint-log"
      >
        {entries.length === 0 ? <p className="note">还没有记录：写盘、撤销、建/删都会记一条。</p> : null}
        {entries.map((entry, index) => (
          <p key={`${entry.at}-${index}`} data-testid="paint-log-entry" className={entry.bad ? 'bad' : undefined}>
            <span className="note">{entry.at}</span> {entry.text}
          </p>
        ))}
      </div>
    </DockFrame>
  );
}
