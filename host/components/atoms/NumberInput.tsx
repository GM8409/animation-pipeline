// B3c · 数字输入：非受控 + 提交时 dispatch（draw 的 R16：受控输入会吞光标）
//
// 三条行为，缺一条就会有人抱怨"打字打一半被跳回去"：
//   1. **非受控**：`defaultValue` 只给一次，输入过程中值不随外部快照回写；
//   2. **提交才发**：`blur` 或回车；`Esc` 撤销本次输入；
//   3. **外部值变了才重置**：`value` 变化（比如 undo、切换选中）时用 `key` 重挂，
//      而不是在输入时改 `defaultValue`。
//
// 为什么用 `key`：React 里改 `defaultValue` 不会重置已挂载的 input，
// 而"切到另一条行为"必须换成新值——`key` 是唯一不引起输入战的办法。
import { useState } from 'react';

export interface NumberInputProps {
  readonly value: number;
  readonly onCommit: (value: number) => void;
  readonly step?: number;
  readonly min?: number;
  readonly label?: string;
  readonly testId?: string;
}

export function NumberInput({ value, onCommit, step = 0.1, min, label, testId }: NumberInputProps) {
  // `draft` 只记"这次输入有没有改过"，用来在 blur 时决定发不发。
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value);

  const commit = (): void => {
    if (draft === null) return;
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    const clamped = min === undefined ? parsed : Math.max(min, parsed);
    setDraft(null);
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <input
      // key 跟着外部值走：外部变了就换一个干净的 input，避免和正在输入的 draft 打架
      key={`${label ?? ''}:${value}`}
      type="number"
      inputMode="decimal"
      aria-label={label}
      data-testid={testId}
      defaultValue={text}
      step={step}
      style={{ width: 72, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          (event.target as HTMLInputElement).blur();
        }
        if (event.key === 'Escape') {
          setDraft(null);
          (event.target as HTMLInputElement).value = String(value);
        }
      }}
    />
  );
}
