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
      <div
        ref={box}
        data-testid="paint-log"
        style={{ maxHeight: 160, overflowY: 'auto', fontFamily: 'ui-monospace, monospace', fontSize: 11, lineHeight: '16px' }}
      >
        {entries.length === 0 ? <p className="muted" style={{ margin: 0 }}>还没有记录：写盘、撤销、建/删都会记一条。</p> : null}
        {entries.map((entry, index) => (
          <p key={`${entry.at}-${index}`} data-testid="paint-log-entry" style={{ margin: 0 }}>
            <span className="muted">{entry.at}</span> {entry.text}
          </p>
        ))}
      </div>
    </DockFrame>
  );
}
