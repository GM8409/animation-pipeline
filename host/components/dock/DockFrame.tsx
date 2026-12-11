// B3c · 坞壳：标题 + 折叠 + 空态。宽度拖拽留到 B3d（它要写工作区设置，G11 工作区档）
//
// 折叠状态是**视图态**，放组件自己的 `useState` 是对的（arch-4 G7：useState 只许存视图态）。
// 它不进 store、不进文件——折起来这件事跟工程无关。
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Empty } from '../atoms/Empty.tsx';

export interface DockFrameProps {
  readonly id: string;
  readonly title: string;
  /** 空态文案；非空时只显示它，不挂子组件。 */
  readonly emptyHint?: string;
  readonly children?: ReactNode;
}

export function DockFrame({ id, title, emptyHint, children }: DockFrameProps) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <section className="dock" data-dock={id} style={{ borderTop: '1px solid #24242c' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px' }}>
        <button
          type="button"
          data-testid={`dock-${id}-toggle`}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
          style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: 0 }}
        >
          {collapsed ? '▸' : '▾'}
        </button>
        <strong style={{ fontWeight: 600 }}>{title}</strong>
      </header>
      {collapsed ? null : (
        <div style={{ padding: '2px 10px 10px' }}>{emptyHint === undefined ? children : <Empty>{emptyHint}</Empty>}</div>
      )}
    </section>
  );
}
