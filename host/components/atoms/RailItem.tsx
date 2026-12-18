// 竖条上的一格：图标 + 一行字（+ 可选角标）。夹在两个页面的 Rail 之间共用。
//
// 2026-12-16 起照 draw 的 `rail-item`（`apps/paint/web/index.html` + `app.css`）：
// 类名、结构、选中态全用 draw 那一套，样式表原样引用，不在这里另写覆盖。
import type { ReactNode } from 'react';

/** 竖条图标：15px、线性、currentColor——跟着按钮的选中态变色。 */
export function RailIcon({ path }: { readonly path: string }) {
  return (
    <span className="rail-ico">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" width="15" height="15">
        <path d={path} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function RailItem({
  testId,
  title,
  ariaLabel,
  label,
  path,
  on,
  badge,
  children,
  onClick,
}: {
  readonly testId: string;
  readonly title: string;
  readonly ariaLabel?: string;
  /** 图标右边那行字。 */
  readonly label?: string;
  readonly path?: string;
  /** 选中态（draw 的 `.rail-item.on`）。 */
  readonly on?: boolean;
  /** 行尾角标（素材 / 段的数量）。 */
  readonly badge?: number;
  /** 不用图标时直接给内容（比如展开/收起的箭头）。 */
  readonly children?: ReactNode;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={on === true ? 'rail-item on' : 'rail-item'}
      data-testid={testId}
      /* 选中态同时给 data-on：`tests/host/rail.test.tsx` 与探针按它判定"当前是哪个面板"，
         视觉仍由 `.rail-item.on` 说了算（`.shell .rail button.rail-item.on` 压过 base 的
         `.rail button[data-on='1']`）。 */
      data-on={on === true ? '1' : '0'}
      title={title}
      aria-label={ariaLabel ?? title}
      onClick={onClick}
    >
      {path === undefined ? children : <RailIcon path={path} />}
      {label === undefined ? null : <span className="rail-label">{label}</span>}
      {/* 角标用 `.tag`（draw 列表右端那种灰小字）。原来用 `.badge`——那是 draw 的"连接状态徽标"，
          带一个 `::before` 圆点，挂在竖条上就变成"● 4"，收成 52px 图标条后更是只剩一坨。 */}
      {badge === undefined ? null : <span className="tag">{badge}</span>}
    </button>
  );
}