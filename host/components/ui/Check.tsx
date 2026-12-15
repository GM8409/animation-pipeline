// UI v2 · Check：14×14 框、行高 22；对勾是内联 path（不在 16 图标表里，不走 icons.tsx）
const CHECK_PATH = 'M3.4 8.4l3 3 6.2-6.6';

export interface CheckProps {
  readonly checked: boolean;
  readonly label: string;
  readonly testId?: string;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly onChange: (next: boolean) => void;
}

export function Check({ checked, label, testId, disabled, title, onChange }: CheckProps) {
  return (
    <label
      className="check"
      data-on={checked ? '1' : undefined}
      data-off={disabled ? '1' : undefined}
      title={title}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        data-testid={testId}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="check__box">
        <svg className="ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path
            d={CHECK_PATH}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span>{label}</span>
    </label>
  );
}
