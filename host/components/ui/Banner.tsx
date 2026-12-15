// UI v2 · Banner：错误走横幅，不挤 24px 状态行；onRetry 时右侧给"重试"按钮
import type { ReactNode } from 'react';

export interface BannerProps {
  readonly children: ReactNode;
  readonly tone?: 'error' | 'warn';
  readonly onRetry?: () => void;
}

export function Banner({ children, tone = 'error', onRetry }: BannerProps) {
  return (
    <div className="banner" data-tone={tone}>
      {children}
      {onRetry === undefined ? null : (
        <button type="button" className="banner__retry" onClick={onRetry}>
          重试
        </button>
      )}
    </div>
  );
}
