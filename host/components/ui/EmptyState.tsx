// UI v2 · EmptyState：图标 + 标题 + 说明 + 主操作；空态必须有主操作，不许只有一句灰字
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';

export interface EmptyStateProps {
  readonly icon?: IconName;
  readonly title: string;
  readonly text?: string;
  readonly action?: ReactNode;
}

export function EmptyState({ icon, title, text, action }: EmptyStateProps) {
  return (
    <div className="empty">
      {icon === undefined ? null : <Icon name={icon} />}
      <span className="empty__title">{title}</span>
      {text === undefined ? null : <span className="empty__text">{text}</span>}
      {action}
    </div>
  );
}
