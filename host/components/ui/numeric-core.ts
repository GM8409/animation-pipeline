// 数字输入框共用内核：格式化 / 解析 / 下界 clamp / 最新值 ref / 防抖定时器。
//
// 只收口四个数值框里真正相同的部分；各自的提交时机、失焦/回滚、多值占位与样式差异留在薄壳里。
import { useCallback, useEffect, useMemo, useRef } from 'react';

/** 显示用：最多 digits 位小数、去掉尾零；非有限数显示空串。 */
export function formatNumeric(n: number, digits: number): string {
  if (!Number.isFinite(n)) return '';
  const scale = 10 ** digits;
  return String(Math.round(n * scale) / scale);
}

/** 解析输入文本：空串 / 非法返回 null；给了 min 就顺带做下界 clamp（与各自旧口径一致）。 */
export function parseNumeric(raw: string, min?: number): number | null {
  if (raw.trim() === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  return min === undefined ? parsed : Math.max(min, parsed);
}

/** 下界 clamp；min 未提供时原样返回。 */
export function clampNumericMin(value: number, min: number | undefined): number {
  return min === undefined ? value : Math.max(min, value);
}

/** 让回调 / 值 ref 始终跟上最新一次渲染的值。 */
export function useLatestRef<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export interface DebounceTimer {
  readonly schedule: (run: () => void, ms: number) => void;
  readonly cancel: () => void;
}

/** 防抖定时器：schedule 会重置上一轮计时；cancel 清掉；卸载时自动清。 */
export function useDebounceTimer(): DebounceTimer {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback((): void => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const schedule = useCallback(
    (run: () => void, ms: number): void => {
      cancel();
      timer.current = setTimeout(() => {
        timer.current = null;
        run();
      }, ms);
    },
    [cancel],
  );
  useEffect(() => cancel, [cancel]);
  return useMemo(() => ({ schedule, cancel }), [schedule, cancel]);
}