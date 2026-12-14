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
//
// 2026-12-15：草稿从 `useState` 换成 `useRef`。回车那条原本是 commit() + blur()，
// 而 blur 又会在同一个 tick 里再 commit 一次——旧的 state 还是打字时的值，
// 于是**同一处改动写两遍盘**：一次是真的改，一次是"改成同一个值"。
// 后果不是多一条 diff，是撤销栈被塞了一层空转：按一下 Ctrl+Z 看着没反应。
import { useRef } from 'react';

export interface NumberInputProps {
  readonly value: number;
  readonly onCommit: (value: number) => void;
  readonly step?: number;
  readonly min?: number;
  readonly label?: string;
  readonly testId?: string;
}

export function NumberInput({ value, onCommit, step = 0.1, min, label, testId }: NumberInputProps) {
  // 草稿只活在这一个 input 元素上：ref 里存一份，`commit` 同步清空，blur 再进来就没事可做。
  const draft = useRef<string | null>(null);

  const commit = (): void => {
    const raw = draft.current;
    if (raw === null) return;
    draft.current = null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = min === undefined ? parsed : Math.max(min, parsed);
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
      defaultValue={String(value)}
      step={step}
      style={{ width: 72, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
      onChange={(event) => {
        draft.current = event.target.value;
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          draft.current = null;
          event.currentTarget.value = String(value);
        }
      }}
    />
  );
}
