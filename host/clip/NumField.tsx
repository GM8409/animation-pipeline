// 数值输入一格（剪辑区右侧面板共用）：输入时视觉立即预览，落盘 0.1s 防抖。
//
// 交互口径（与绘画台实例面板一致）：
//   · 每个可解析的数字立即回调 `onPreview`（画布 / 面板实时变，不写盘）；
//   · 停手 100ms 自动回调 `onCommit` 落一次盘；失焦 / 回车立即 flush；
//   · Esc 撤销还没落盘的输入并恢复聚焦前（或上次落盘后）的显示；
//   · 非聚焦时外部值回写同步到输入框（双向）；聚焦期间不覆盖用户草稿；
//   · `onCommit` 返回 `false` = 被校验拒绝（撤预览 + 回落输入框）；
//     返回 `'preview'` = 只是更新了「未落帧预览」（比如姿态 pending），并没有真写盘：
//     Esc 仍要能撤掉它，输入框在失焦后保留用户写的数；
//   · `min` / `max` 只交给原生 input 约束步进箭头；越界原因由调用方的纯编辑函数抛出，在面板里就近报错。
import { useEffect, useRef, useState } from 'react';

type CommitOutcome = boolean | 'preview' | void;
type FlushOutcome = 'ok' | 'reject' | 'preview' | 'none';

export interface NumFieldProps {
  readonly value: number;
  /** 输入过程中立即生效的显示预览（不落盘）。 */
  readonly onPreview?: (value: number) => void;
  /** 防抖结束 / 失焦 / 回车时的落盘；false = 拒绝（回滚），'preview' = 仅更新未落帧预览（不写盘）。 */
  readonly onCommit: (value: number) => CommitOutcome;
  /** 撤掉尚未落盘的预览（Esc / 撤销输入 / 预览被拒）。 */
  readonly onCancel?: () => void;
  /** 聚焦时记下当前状态作为 Esc 回滚基线（调用方按需使用）。 */
  readonly onBaseline?: () => void;
  readonly debounceMs?: number;
  readonly step?: number;
  readonly min?: number;
  readonly max?: number;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly label?: string;
  readonly testId?: string;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '';
  const r = Math.round(n * 1000) / 1000;
  return String(r);
}

export function NumField({
  value,
  onPreview,
  onCommit,
  onCancel,
  onBaseline,
  debounceMs = 100,
  step = 1,
  min,
  max,
  disabled = false,
  title,
  label,
  testId,
}: NumFieldProps) {
  const shown = fmt(value);
  const [text, setText] = useState(shown);
  const editing = useRef(false);
  const dirty = useRef(false);
  /** 聚焦时 / 上次成功落盘后的值：Esc、非法输入与被拒时回到这里。 */
  const baseValue = useRef(value);
  const lastPreview = useRef<number | null>(null);
  /** 防抖时被接受为「仅预览」的值：还没真写盘，Esc 仍可撤。 */
  const transientValue = useRef<number | null>(null);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const baselineRef = useRef(onBaseline);
  baselineRef.current = onBaseline;

  const clearTimer = (): void => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const cancelActivePreview = (): void => {
    const had = lastPreview.current !== null || transientValue.current !== null;
    lastPreview.current = null;
    transientValue.current = null;
    if (!had) return;
    if (cancelRef.current !== undefined) cancelRef.current();
    else previewRef.current?.(baseValue.current);
  };

  /** 把挂起的值落一次盘；返回结果。防抖 / 失焦 / 回车只写一次。 */
  const flush = (): FlushOutcome => {
    clearTimer();
    const next = pending.current;
    pending.current = null;
    if (next === null) return 'none';
    if (next === baseValue.current) {
      cancelActivePreview();
      return 'ok';
    }
    const accepted = commitRef.current(next);
    if (accepted === false) {
      cancelActivePreview();
      return 'reject';
    }
    if (accepted === 'preview') {
      // 只是未落帧预览：不推进基线，Esc 仍可撤掉。
      transientValue.current = next;
      lastPreview.current = null;
      return 'preview';
    }
    transientValue.current = null;
    baseValue.current = next;
    lastPreview.current = null;
    return 'ok';
  };

  const cancel = (): void => {
    editing.current = false;
    dirty.current = false;
    clearTimer();
    pending.current = null;
    cancelActivePreview();
    setText(fmt(baseValue.current));
  };

  const parse = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return parsed;
  };

  const finish = (): void => {
    if (!editing.current) return;
    editing.current = false;
    clearTimer();
    if (!dirty.current) {
      setText(fmt(baseValue.current));
      return;
    }
    const next = parse(text);
    if (next === null) {
      pending.current = null;
      cancelActivePreview();
      setText(fmt(baseValue.current));
      return;
    }
    if (next === baseValue.current) {
      pending.current = null;
      cancelActivePreview();
      setText(fmt(baseValue.current));
      return;
    }
    if (transientValue.current === next) {
      // 防抖时已经接受为未落帧预览：失焦不重复提交，也不把输入框改回旧值。
      pending.current = null;
      lastPreview.current = null;
      setText(fmt(next));
      return;
    }
    // 失焦 / 回车前最后一次输入可能还没来得及走防抖：确保预览到位后立即落盘。
    if (lastPreview.current !== next) {
      lastPreview.current = next;
      previewRef.current?.(next);
    }
    pending.current = next;
    const result = flush();
    if (result === 'preview') {
      setText(fmt(next));
      return;
    }
    setText(fmt(baseValue.current));
  };

  useEffect(() => clearTimer, []);
  // 外部值回写（画布拖动 / 撤销 / 提交回执 / 播放头切换）：没聚焦时同步；聚焦期间不覆盖用户草稿。
  useEffect(() => {
    if (!editing.current) setText(shown);
  }, [shown]);

  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      data-testid={testId}
      value={text}
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      title={title}
      onFocus={() => {
        editing.current = true;
        baseValue.current = valueRef.current;
        lastPreview.current = null;
        transientValue.current = null;
        pending.current = null;
        dirty.current = false;
        baselineRef.current?.();
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        dirty.current = true;
        transientValue.current = null;
        clearTimer();
        const next = parse(raw);
        if (next === null) {
          pending.current = null;
          return;
        }
        lastPreview.current = next;
        pending.current = next;
        previewRef.current?.(next);
        timer.current = setTimeout(() => {
          timer.current = null;
          const result = flush();
          if (result === 'reject') setText(fmt(baseValue.current));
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
  );
}