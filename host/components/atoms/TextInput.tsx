// B6d · 文本输入：与 NumberInput 同一套纪律（非受控、提交才发、外部值变了才重挂）
//
// 多一条：**空串等于"这一项没填"**。`params` 里的可选键（`move.to.mark`、`appear.depth`）
// 删掉与写成空串是两件事——schema 会拒空串，求值器会把空串当落点名去找。清空就删键。
import { useState } from 'react';

export interface TextInputProps {
  readonly value: string | null;
  readonly onCommit: (value: string | null) => void;
  readonly label?: string;
  readonly testId?: string;
  readonly placeholder?: string;
}

export function TextInput({ value, onCommit, label, testId, placeholder }: TextInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value ?? '';

  const commit = (): void => {
    if (draft === null) return;
    setDraft(null);
    const next = draft.trim();
    if (next === (value ?? '')) return;
    onCommit(next === '' ? null : next);
  };

  return (
    <input
      key={`${label ?? ''}:${value ?? ''}`}
      type="text"
      aria-label={label}
      data-testid={testId}
      placeholder={placeholder}
      defaultValue={text}
      style={{ width: 132, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          (event.target as HTMLInputElement).blur();
        }
        if (event.key === 'Escape') {
          setDraft(null);
          (event.target as HTMLInputElement).value = text;
        }
      }}
    />
  );
}
