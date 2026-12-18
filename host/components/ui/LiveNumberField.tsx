// 实例面板用的数值输入：显示即时生效，落盘 0.1s 防抖。
//
// 与 `NumberField` 的区别：
//   · 非受控 number 输入（同 `RadiusInput`）：不重挂 DOM，中间态 "0." / "-" 不会被 React 清空；
//   · 每个可解析的输入立即回调 `onPreview`（画布实时变，走对象态预览替身，不写盘）；
//   · 停手 100ms 后回调 `onCommit` 落一次盘；失焦 / 回车立即 flush，Esc 取消并恢复聚焦前的显示；
//   · 非聚焦时外部值回写会同步到输入框（双向），聚焦期间不覆盖用户草稿。
import { useEffect, useRef } from 'react';

export interface LiveNumberFieldProps {
  readonly value: number;
  /** 输入过程中立即生效的显示预览（不落盘）。 */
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

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '';
  const r = Math.round(n * 100) / 100;
  return String(r);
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
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  const writeDom = (next: string): void => {
    const el = inputRef.current;
    if (el !== null) el.value = next;
  };

  const clearTimer = (): void => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const parse = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return min === undefined ? parsed : Math.max(min, parsed);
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

  useEffect(() => clearTimer, []);
  // 外部值回写（画布拖动 / 撤销 / 提交回执）：没聚焦时同步到输入框；聚焦期间不覆盖用户草稿。
  useEffect(() => {
    if (!focused.current) writeDom(fmt(value));
  }, [value]);
  // 换选中的部件（label / testId 变了）时丢掉上一块的定时器与草稿，避免把旧值写给新部件。
  useEffect(() => {
    clearTimer();
    pending.current = null;
    lastPreview.current = null;
    committed.current = null;
    focused.current = false;
    dirty.current = false;
    writeDom(fmt(valueRef.current));
  }, [label, testId]);

  const finish = (): void => {
    if (!focused.current) return;
    focused.current = false;
    clearTimer();
    const raw = inputRef.current?.value ?? '';
    const next = parse(raw);
    if (!dirty.current) {
      if (next === null) writeDom(fmt(valueRef.current));
      return;
    }
    if (next === null) {
      pending.current = null;
      const back = revert();
      writeDom(fmt(back));
      return;
    }
    if (next === committed.current) {
      pending.current = null;
      lastPreview.current = null;
      writeDom(fmt(next));
      return;
    }
    showPreview(next);
    pending.current = next;
    flush();
    writeDom(fmt(next));
  };

  const cancel = (): void => {
    focused.current = false;
    clearTimer();
    pending.current = null;
    const back = revert();
    writeDom(fmt(back));
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flex: '1 1 0', minWidth: 0, width: 'auto' }}>
      <input
        ref={inputRef}
        type="number"
        inputMode="decimal"
        aria-label={label}
        data-testid={testId}
        defaultValue={fmt(value)}
        step={step}
        style={{ width: '100%', minWidth: 0 }}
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
          const next = parse(raw);
          dirty.current = true;
          clearTimer();
          if (next === null) {
            pending.current = null;
            return;
          }
          showPreview(next);
          pending.current = next;
          timer.current = setTimeout(() => {
            timer.current = null;
            flush();
          }, debounceMs);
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
      {unit === undefined ? null : (
        <span style={{ width: 'auto', flex: 'none', fontSize: 9.5, color: '#6d7887' }}>{unit}</span>
      )}
    </span>
  );
}