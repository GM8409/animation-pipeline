// UI v2 · Tooltip：hover / 键盘聚焦出，延迟 400ms（transition-delay 写在 controls.css），
// 默认定位右侧，side=top 切到上方
import type { ReactNode } from 'react';

export interface TooltipProps {
  readonly text: string;
  readonly side?: 'right' | 'top';
  readonly children: ReactNode;
}

export function Tooltip({ text, side = 'right', children }: TooltipProps) {
  return (
    <span className="tipwrap">
      {children}
      <span className={side === 'top' ? 'tip tip--top' : 'tip'} role="tooltip">
        {text}
      </span>
    </span>
  );
}
