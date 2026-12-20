// 工程 modal 左侧位置导航：最近 / 默认工程 / 此电脑。
// 只负责展示选中态与回调；右侧显示什么由 ProjectModal 按 section 决定。
import type { ReactNode } from 'react';
import { ClockIcon, FolderIcon, MonitorIcon } from './ExplorerIcons.tsx';

export type ExplorerSection = 'recent' | 'default' | 'computer';

export const SECTION_TITLE: Record<ExplorerSection, string> = {
  recent: '最近',
  default: '默认工程',
  computer: '此电脑',
};

export function ExplorerNav({
  section,
  recentCount,
  onSelect,
}: {
  readonly section: ExplorerSection;
  readonly recentCount: number;
  readonly onSelect: (next: ExplorerSection) => void;
}) {
  const item = (id: ExplorerSection, icon: ReactNode, label: string, extra?: string): ReactNode => (
    <button
      type="button"
      className={section === id ? 'pm-nav-item on' : 'pm-nav-item'}
      data-testid={`nav-${id}`}
      data-on={section === id ? '1' : undefined}
      aria-current={section === id ? 'page' : undefined}
      onClick={() => onSelect(id)}
    >
      <span className="pm-nav-ico">{icon}</span>
      <span className="pm-nav-label">{label}</span>
      {extra === undefined ? null : <span className="pm-nav-badge">{extra}</span>}
    </button>
  );

  return (
    <nav className="pm-side" aria-label="位置">
      <div className="pm-side-title">位置</div>
      <div className="pm-nav-group">
        {item('recent', <ClockIcon size={16} />, '最近', recentCount > 0 ? String(recentCount) : undefined)}
        {item('default', <FolderIcon size={16} />, '默认工程')}
        {item('computer', <MonitorIcon size={16} />, '此电脑')}
      </div>
      <div className="pm-side-foot">
        <span className="pm-side-dot" aria-hidden="true" />
        仅浏览 writer 可访问的目录
      </div>
    </nav>
  );
}