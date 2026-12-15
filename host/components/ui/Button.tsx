// UI v2 · Button：变体走 variant，不写内联色；选中态用 data-on，不是换类
import type { ReactNode } from 'react';

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';

export interface ButtonProps {
  readonly variant?: ButtonVariant;
  readonly size?: 'md' | 'sm';
  readonly block?: boolean;
  readonly on?: boolean;
  readonly testId?: string;
  readonly title?: string;
  readonly disabled?: boolean;
  readonly onClick?: () => void;
  readonly children: ReactNode;
}

export function Button({
  variant = 'default',
  size,
  block,
  on,
  testId,
  title,
  disabled,
  onClick,
  children,
}: ButtonProps) {
  const classes = ['btn'];
  if (variant !== 'default') classes.push(`btn--${variant}`);
  if (size === 'sm') classes.push('btn--sm');
  if (block) classes.push('btn--block');

  return (
    <button
      type="button"
      className={classes.join(' ')}
      data-testid={testId}
      data-on={on ? '1' : undefined}
      title={title}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
