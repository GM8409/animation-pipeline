// UI v2 · NumberField：行为照抄 atoms/NumberInput——非受控、提交才发、外部值变了才重挂
//
// 三条行为，缺一条就会有人抱怨"打字打一半被跳回去"：
//   1. 非受控：defaultValue 只给一次，输入过程中值不随外部快照回写；
//   2. 提交才发：blur 或回车；Esc 撤销本次输入；
//   3. 外部值变了才重置：value 变化（undo、切换选中）时用 key 重挂，不在输入时改 defaultValue。
import { useRef } from 'react';
import { clampNumericMin, formatNumeric } from './numeric-core.ts';
import { NUMBER_INPUT_STYLE, NumberUnitShell } from './NumberUnitShell.tsx';

export interface NumberFieldProps {
  readonly value: number;
  readonly onCommit: (value: number) => void;
  readonly step?: number;
  readonly min?: number;
  readonly label?: string;
  readonly testId?: string;
  readonly unit?: string;
}

export function NumberField({ value, onCommit, step = 0.1, min, label, testId, unit }: NumberFieldProps) {
  // 草稿只活在这一个 input 元素上：ref 里存一份，commit 同步清空，blur 再进来就没事可做。
  const draft = useRef<string | null>(null);

  const commit = (): void => {
    const raw = draft.current;
    if (raw === null) return;
    draft.current = null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = clampNumericMin(parsed, min);
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <NumberUnitShell unit={unit}>
      <input
        // key 跟着外部值走：外部变了就换一个干净的 input，避免和正在输入的 draft 打架
        key={`${label ?? ''}:${value}`}
        type="number"
        inputMode="decimal"
        aria-label={label}
        data-testid={testId}
        defaultValue={formatNumeric(value, 2)}
        step={step}
        style={NUMBER_INPUT_STYLE}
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
            event.currentTarget.value = formatNumeric(value, 2);
          }
        }}
      />
    </NumberUnitShell>
  );
}