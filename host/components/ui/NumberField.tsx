// UI v2 · NumberField：行为照抄 atoms/NumberInput——非受控、提交才发、外部值变了才重挂
//
// 三条行为，缺一条就会有人抱怨"打字打一半被跳回去"：
//   1. 非受控：defaultValue 只给一次，输入过程中值不随外部快照回写；
//   2. 提交才发：blur 或回车；Esc 撤销本次输入；
//   3. 外部值变了才重置：value 变化（undo、切换选中）时用 key 重挂，不在输入时改 defaultValue。
import { useRef } from 'react';

export interface NumberFieldProps {
  readonly value: number;
  readonly onCommit: (value: number) => void;
  readonly step?: number;
  readonly min?: number;
  readonly label?: string;
  readonly testId?: string;
  readonly unit?: string;
}

/** 显示用：最多两位小数、去掉尾零（45.9301686945106 → 45.93，320 → 320）。 */
function fmt(n: number): string {
  if (!Number.isFinite(n)) return '';
  const r = Math.round(n * 100) / 100;
  return String(r);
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
    const clamped = min === undefined ? parsed : Math.max(min, parsed);
    if (clamped !== value) onCommit(clamped);
  };

  return (
    // width:auto 是必须的：draw 的 `.row span`（part-lab.css 87）把行内每个 span 定死 52px，
    // 不显式覆盖的话四个数值框会被压成小方块，字母 x/w 挤到框外。
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flex: '1 1 0', minWidth: 0, width: 'auto' }}>
      <input
        // key 跟着外部值走：外部变了就换一个干净的 input，避免和正在输入的 draft 打架
        key={`${label ?? ''}:${value}`}
        type="number"
        inputMode="decimal"
        aria-label={label}
        data-testid={testId}
        defaultValue={fmt(value)}
        step={step}
        style={{ width: '100%', minWidth: 0 }}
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
            event.currentTarget.value = fmt(value);
          }
        }}
      />
      {/* 单位必须 `width:auto`：draw 的 `.row span{width:52px;flex:none}` 是给标签列的，
          单位写成裸 span 会被撑成 52px，一个 `.row` 里四个数值框就全被挤成小白块。 */}
      {unit === undefined ? null : (
        <span style={{ width: 'auto', flex: 'none', fontSize: 9.5, color: '#6d7887' }}>{unit}</span>
      )}
    </span>
  );
}
