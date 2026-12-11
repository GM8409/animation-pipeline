// B6d · 枚举下拉：schema 的 `enum` 直接变成选项，不另写一份
//
// "（不填）"那一项对应 `undefined`：`ease` / `align` 这类键不填就是默认行为，
// 硬塞一个默认值写进文件，会把"没说过"变成"说过等于这个"——两种作者意图不该被抹平。
import type { ReactNode } from 'react';

export interface EnumSelectProps {
  readonly value: string | null;
  readonly options: readonly string[];
  readonly onCommit: (value: string | null) => void;
  readonly label?: string;
  readonly testId?: string;
}

const BLANK = '';

export function EnumSelect({ value, options, onCommit, label, testId }: EnumSelectProps): ReactNode {
  return (
    <select
      aria-label={label}
      data-testid={testId}
      value={value ?? BLANK}
      style={{ background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 2px' }}
      onChange={(event) => onCommit(event.target.value === BLANK ? null : event.target.value)}
    >
      <option value={BLANK}>（不填）</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}
