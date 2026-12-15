// UI v2 · Slider：原生 range 透明铺在轨道上（保留原生可拖与键盘），
// fill 宽度与 thumb 位置按 value 算；拖动中 onInput 实时回，松手 onCommit 收口
export interface SliderProps {
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly label: string;
  readonly testId?: string;
  readonly unit?: string;
  readonly onInput: (v: number) => void;
  readonly onCommit?: (v: number) => void;
  readonly format?: (v: number) => string;
}

export function Slider({ value, min = 0, max = 100, step = 1, label, testId, unit, onInput, onCommit, format }: SliderProps) {
  const span = max - min || 1;
  const pct = Math.max(0, Math.min(1, (value - min) / span));
  const pctText = `${pct * 100}%`;
  const shown = format !== undefined ? format(value) : `${value}${unit ?? ''}`;

  const commit = (): void => {
    onCommit?.(value);
  };

  return (
    <div className="slider" data-testid={testId}>
      <div className="slider__track">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(event) => onInput(Number(event.target.value))}
          onPointerUp={commit}
          onBlur={commit}
        />
        <span className="slider__fill" style={{ width: pctText }} />
        <span className="slider__thumb" style={{ left: pctText }} />
      </div>
      <span className="slider__val">{shown}</span>
    </div>
  );
}
