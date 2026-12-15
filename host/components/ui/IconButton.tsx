// UI v2 · IconButton：24×24 热区，title 给中文名，aria-label 同文案
import { Icon, type IconName } from './icons.tsx';

export interface IconButtonProps {
  readonly icon: IconName;
  readonly label: string;
  readonly on?: boolean;
  readonly testId?: string;
  readonly disabled?: boolean;
  readonly onClick?: () => void;
}

export function IconButton({ icon, label, on, testId, disabled, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      className="iconbtn"
      data-testid={testId}
      data-on={on ? '1' : undefined}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
