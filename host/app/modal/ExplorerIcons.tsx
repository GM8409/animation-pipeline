// 工程 modal 的线性 SVG 图标：统一 16px 网格、currentColor、1.4px 圆头描边。
// 旧 modal 的关闭按钮只有文字没有图标；这里把位置区、文件夹、工程、时钟、电脑、关闭、上一级都补齐。
import type { ReactNode } from 'react';

interface IconProps {
  readonly size?: number;
  readonly className?: string;
}

function Svg({ size = 15, className, children }: IconProps & { readonly children: ReactNode }) {
  return (
    <svg
      className={className === undefined ? 'pm-ico' : `pm-ico ${className}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M1.8 4.2a1 1 0 0 1 1-1h3l1.4 1.6h6a1 1 0 0 1 1 1v6.4a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1z" />
    </Svg>
  );
}

export function ProjectFolderIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M1.8 4.2a1 1 0 0 1 1-1h3l1.4 1.6h6a1 1 0 0 1 1 1v6.4a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1z" />
      <path d="M6.1 7.4h3.8v3.8H6.1z" fill="currentColor" stroke="none" opacity="0.72" />
    </Svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8" r="5.4" />
      <path d="M8 4.8V8l2.2 1.4" />
    </Svg>
  );
}

export function MonitorIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="1.8" y="2.6" width="12.4" height="8.4" rx="1.1" />
      <path d="M5.6 13.6h4.8M8 11v2.6" />
    </Svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8" />
    </Svg>
  );
}

export function ArrowUpIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 12.6V3.6M4.5 7.1L8 3.5l3.5 3.6" />
    </Svg>
  );
}

export function ChevronIcon({ dir = 'right', ...props }: IconProps & { readonly dir?: 'right' | 'down' | 'left' }) {
  const d = dir === 'down' ? 'M4.2 6.2L8 10l3.8-3.8' : dir === 'left' ? 'M10 3.8L6.2 8l3.8 4.2' : 'M6.2 3.8L10 8l-3.8 4.2';
  return (
    <Svg {...props}>
      <path d={d} />
    </Svg>
  );
}