// 导出播放器内联 SVG 图标（零外部资源；统一 16px 线性风格，避免文字符号挤在一起）。
const PATHS: Record<string, string> = {
  play: '<path d="M8 5.2v13.6L18.6 12z" fill="currentColor"/>',
  pause: '<path d="M6.5 5h3.6v14H6.5zM13.9 5h3.6v14h-3.6z" fill="currentColor"/>',
  expand:
    '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  shrink:
    '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronLeft:
    '<path d="M14.5 5.5L8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronRight:
    '<path d="M9.5 5.5L16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  stepNext:
    '<path d="M4.5 12h13M12.5 6.5L18 12l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  skipNext:
    '<path d="M5 6l7 6-7 6zM13.5 6l5 6-5 6z" fill="currentColor"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 5v14M16 5v14M3 9.5h5M16 9.5h5M3 14.5h5M16 14.5h5" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  slides:
    '<rect x="3.5" y="5" width="17" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 20h8M12 17v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
};

export function svgIcon(name: keyof typeof PATHS | string, size = 16): string {
  const body = PATHS[name] ?? '';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${body}</svg>`;
}