// UI v2 · Slider：原生 range，外套 draw 的 `.row`（标签 52px + 控件 + 数值）。
//
// 2026-12-16：去掉自绘的 `.slider__track / __fill / __thumb / __val`。那四个类只存在于
// 旧的 controls.css，绘画台已经不引它 —— 结果就是原生 range 上叠两个裸 span（没有定位、
// 参与文档流），一排滑杆全被挤烂。draw 本身也没定制过滑杆外观（app.css 只有
// `.dock .row input[type=range]{min-width:0}`），所以这里照它的写法：`row > span + input + b.val`。
//
// 拖动中 onInput 实时回，松手 onCommit 收口。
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
  /** 显式给标签时用它当行首文字；不给就不画标签（外面已经有 `.row` 的 span）。 */
  readonly showLabel?: boolean;
}

export function Slider({ value, min = 0, max = 100, step = 1, label, testId, unit, onInput, onCommit, format, showLabel = false }: SliderProps) {
  const shown = format !== undefined ? format(value) : `${value}${unit ?? ''}`;

  const commit = (): void => {
    onCommit?.(value);
  };

  return (
    <label className="row" data-testid={testId}>
      {showLabel ? <span>{label}</span> : null}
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
      <b className="val">{shown}</b>
    </label>
  );
}