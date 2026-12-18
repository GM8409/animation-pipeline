// 数值输入一格（右侧面板共用）：聚焦时不被外部刷新（播放头每帧改 value）覆盖，失焦 / Enter 才提交。
//
// `min` / `max` 只交给原生 input 约束步进箭头；越界的原因由调用方的纯编辑函数抛出
// （CoreEditError / ProjectEditError），在面板里就近显示成一句人话。
import { useEffect, useState } from 'react';

export interface NumFieldProps {
  readonly value: number;
  readonly onCommit: (next: number) => void;
  readonly step?: number;
  readonly min?: number;
  readonly max?: number;
  readonly disabled?: boolean;
  readonly title?: string;
}

export function NumField({ value, onCommit, step = 1, min, max, disabled = false, title }: NumFieldProps) {
  const shown = String(Math.round(value * 1000) / 1000);
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  // 播放时 value 每帧都在变；正在输入的数字不能被它覆盖掉。
  useEffect(() => {
    if (!editing) setText(shown);
  }, [shown, editing]);
  const commit = (): void => {
    setEditing(false);
    const next = Number(text);
    if (text.trim() === '' || !Number.isFinite(next) || next === value) {
      setText(shown);
      return;
    }
    onCommit(next);
  };
  return (
    <input
      type="number"
      value={text}
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      title={title}
      onFocus={() => setEditing(true)}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          setText(shown);
          setEditing(false);
          event.currentTarget.blur();
        }
      }}
    />
  );
}