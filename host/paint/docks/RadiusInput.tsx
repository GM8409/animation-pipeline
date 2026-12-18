// 影响半径输入框：保留原生 number 输入的上下调节步进按钮，同时边输入边刷新缓冲区。
//
// 用非受控 `type=number`（受控 number 输入在 "0." 这类中间态会被 React 清空），
// 聚焦期间不覆盖用户正在敲的文本；`onInput` 只要值可解析就立即回调 onLive（含步进箭头），
// 失焦 / 回车时整理数值并回调 onEnd，Esc 撤销回聚焦时的值。
import { useEffect, useRef } from 'react';

export interface RadiusInputProps {
  /** null = 多根骨半径不一致（显示占位 “多值”）。 */
  readonly value: number | null;
  readonly disabled?: boolean;
  readonly testId: string;
  readonly title?: string;
  readonly placeholder?: string;
  readonly min?: number;
  readonly onLive: (next: number) => void;
  readonly onEnd?: () => void;
}

export function RadiusInput({ value, disabled = false, testId, title, placeholder, min = 0, onLive, onEnd }: RadiusInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const focused = useRef(false);
  const start = useRef<number | null>(value);

  const writeDom = (next: number | null): void => {
    const el = inputRef.current;
    if (el !== null) el.value = next === null ? '' : String(next);
  };

  useEffect(() => {
    if (!focused.current) writeDom(value);
  }, [value]);

  const clamp = (next: number): number => Math.max(min, next);

  const finish = (): void => {
    if (!focused.current) return;
    focused.current = false;
    const el = inputRef.current;
    if (el === null) {
      onEnd?.();
      return;
    }
    const raw = el.value.trim();
    const parsed = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(parsed)) {
      writeDom(value);
      onEnd?.();
      return;
    }
    const next = clamp(parsed);
    writeDom(next);
    if (next !== value) onLive(next);
    onEnd?.();
  };

  const cancel = (): void => {
    const back = start.current;
    // 没改动就不发 onLive，避免 Esc 空按也占一步撤销。
    if (back !== null && back !== value) onLive(back);
    writeDom(back);
    focused.current = false;
    onEnd?.();
  };

  return (
    <input
      ref={inputRef}
      type="number"
      className="num"
      data-testid={testId}
      min={min}
      step={0.1}
      defaultValue={value === null ? '' : String(value)}
      disabled={disabled}
      title={title}
      placeholder={placeholder}
      onFocus={() => {
        focused.current = true;
        start.current = value;
      }}
      onInput={(event) => {
        const raw = event.currentTarget.value;
        if (raw.trim() === '') return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) onLive(clamp(parsed));
      }}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          cancel();
          event.currentTarget.blur();
        }
      }}
    />
  );
}