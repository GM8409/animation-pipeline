// Field：一行「标签 + 控件」。
// 2026-12-16 起直接用 draw 的 `.row`（`part-lab.css`：标签宽 52、字 12px、行距 7px），
// 不再自己定标签列宽——一处定宽，所有坞里的字段就都跟着对齐。
import type { ReactNode } from 'react';

export interface FieldProps {
  readonly label: string;
  readonly children: ReactNode;
  readonly wide?: boolean;
}

export function Field({ label, children }: FieldProps) {
  return (
    <div className="row">
      <span>{label}</span>
      {children}
    </div>
  );
}