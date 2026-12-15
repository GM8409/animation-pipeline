// UI v2 · Field：标签列宽写死，只摆标签 + 控件，children 外面不再包东西
import type { ReactNode } from 'react';

export interface FieldProps {
  readonly label: string;
  readonly children: ReactNode;
  readonly wide?: boolean;
}

export function Field({ label, children, wide }: FieldProps) {
  return (
    <div className="field">
      <span className={wide ? 'field__label field__label--wide' : 'field__label'}>{label}</span>
      {children}
    </div>
  );
}
