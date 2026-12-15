// UI v2 · Segmented：一组模式 = 单选分段，不是三个并排按钮
import { Icon, type IconName } from './icons.tsx';

export interface SegmentedItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  readonly disabled?: boolean;
  readonly title?: string;
}

export interface SegmentedProps {
  readonly items: readonly SegmentedItem[];
  readonly value: string | null;
  readonly onChange: (id: string) => void;
  readonly testId?: string;
  readonly ariaLabel?: string;
}

export function Segmented({ items, value, onChange, testId, ariaLabel }: SegmentedProps) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel} data-testid={testId}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="seg__item"
          data-on={value === item.id ? '1' : undefined}
          disabled={item.disabled}
          title={item.title}
          onClick={() => onChange(item.id)}
        >
          {item.icon !== undefined ? <Icon name={item.icon} /> : null}
          {item.label}
        </button>
      ))}
    </div>
  );
}
