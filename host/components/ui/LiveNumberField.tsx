// 实例面板用的数值输入：显示即时生效，落盘 0.1s 防抖。
//
// 与 `NumberField` 的区别：
//   · 非受控 number 输入（同 `RadiusInput`）：不重挂 DOM，中间态 "0." / "-" 不会被 React 清空；
//   · 每个可解析的输入立即回调 `onPreview`（画布实时变，走对象态预览替身，不写盘）；
//   · 停手 100ms 后回调 `onCommit` 落一次盘；失焦 / 回车立即 flush，Esc 取消并恢复聚焦前的显示；
//   · 非聚焦时外部值回写会同步到输入框（双向），聚焦期间不覆盖用户草稿。
import { useEffect, useRef } from 'react';
import { formatNumeric, parseNumeric, useDebounceTimer, useLatestRef } from './numeric-core.ts';
import { NUMBER_INPUT_STYLE, NumberUnitShell } from './NumberUnitShell.tsx';

export interface LiveNumberFieldProps {
  readonly value: number;
  /** 输入过程中立即生效的显示预览（不写盘）。 */
  readonly onPreview?: (value: number) => void;
  /** 防抖结束 / 失焦 / 回车时的落盘。 */
  readonly onCommit: (value: number) => void;
  readonly debounceMs?: number;
  readonly step?: number;
  readonly min?: number;
  readonly label?: string;
  readonly testId?: string;
  readonly unit?: string;
}

export function LiveNumberField({ value, onPreview, onCommit, debounceMs = 100, step = 0.1, min, label, testId, unit }: LiveNumberFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const focused = useRef(false);
  /** 聚焦后是否真的改过输入：只聚焦再失焦不触发落盘。 */
  const dirty = useRef(false);
  const start = useRef(value);
  const lastPreview = useRef<number | null>(null);
  const pending = useRef<number | null>(null);
  /** 最近一次已经发出落盘的数值：失焦 / 回车与防抖定时器撞车时不重复写。 */
  const committed = useRef<number | null>(null);
  const { schedule, cancel: clearTimer } = useDebounceTimer();
  const valueRef = useLatestRef(value);
  const previewRef = useLatestRef(onPreview);
  const commitRef = useLatestRef(onCommit);

  const writeDom = (next: string): void => {
    const el = inputRef.current;
    if (el !== null) el.value = next;
  };

  const showPreview = (next: number): void => {
    lastPreview.current = next;
    previewRef.current?.(next);
  };

  /** 把挂起的值立刻落一次盘（定时器 / 失焦 / 回车共用，保证一次编辑只提交一次）。 */
  const flush = (): void => {
    clearTimer();
    const next = pending.current;
    pending.current = null;
    if (next === null) return;
    committed.current = next;
    start.current = next;
    lastPreview.current = null;
    commitRef.current(next);
  };

  const revert = (): number => {
    const shown = lastPreview.current;
    lastPreview.current = null;
    if (shown === null) return valueRef.current;
    if (shown !== start.current) previewRef.current?.(start.current);
    return start.current;
  };

  // 外部值回写（画布拖动 / 撤销 / 提交回执）：没聚焦时同步到输入框；聚焦期间不覆盖用户草稿。
  useEffect(() => {
    if (!focused.current) writeDom(formatNumeric(value, 2));
  }, [value]);
  // 换选中的部件（label / testId 变了）时丢掉上一块的定时器与草稿，避免把旧值写给新部件。
  useEffect(() => {
    clearTimer();
    pending.current = null;
    lastPreview.current = null;
    committed.current = null;
    focused.current = false;
    dirty.current = false;
    writeDom(formatNumeric(valueRef.current, 2));
  }, [label, testId, clearTimer, valueRef]);

  const finish = (): void => {
    if (!focused.current) return;
    focused.current = false;
    clearTimer();
    const raw = inputRef.current?.value ?? '';
    const next = parseNumeric(raw, min);
    if (!dirty.current) {
      if (next === null) writeDom(formatNumeric(valueRef.current, 2));
      return;
    }
    if (next === null) {
      pending.current = null;
      const back = revert();
      writeDom(formatNumeric(back, 2));
      return;
    }
    if (next === committed.current) {
      pending.current = null;
      lastPreview.current = null;
      writeDom(formatNumeric(next, 2));
      return;
    }
    showPreview(next);
    pending.current = next;
    flush();
    writeDom(formatNumeric(next, 2));
  };

  const cancel = (): void => {
    focused.current = false;
    clearTimer();
    pending.current = null;
    const back = revert();
    writeDom(formatNumeric(back, 2));
  };

  return (
    <NumberUnitShell unit={unit}>
      <input
        ref={inputRef}
        type="number"
        inputMode="decimal"
        aria-label={label}
        data-testid={testId}
        defaultValue={formatNumeric(value, 2)}
        step={step}
        style={NUMBER_INPUT_STYLE}
        onFocus={() => {
          focused.current = true;
          start.current = valueRef.current;
          lastPreview.current = null;
          pending.current = null;
          committed.current = null;
          dirty.current = false;
        }}
        onChange={(event) => {
          const raw = event.target.value;
          const next = parseNumeric(raw, min);
          dirty.current = true;
          clearTimer();
          if (next === null) {
            pending.current = null;
            return;
          }
          showPreview(next);
          pending.current = next;
          schedule(() => flush(), debounceMs);
        }}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            finish();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            cancel();
            event.currentTarget.blur();
          }
        }}
      />
    </NumberUnitShell>
  );
}