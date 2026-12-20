// 工程 modal 左侧「最近」对应的右栏：最近打开过的工程列表。
// 点一条直接走 `onOpen`（modal 的打开流程会写 saveRoot 并触发 /scene 重读）。
import { ClockIcon, ProjectFolderIcon } from './ExplorerIcons.tsx';
import type { RecentProject } from '../../recent-projects.ts';

function timeLabel(at: number): string {
  if (at <= 0) return '';
  try {
    return new Date(at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function RecentList({
  items,
  onOpen,
}: {
  readonly items: readonly RecentProject[];
  readonly onOpen: (root: string) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="pm-empty" data-testid="recent-empty">
        <ClockIcon size={24} />
        <strong>还没有最近工程</strong>
        <span>打开一个工程后，它会出现在这里。</span>
      </div>
    );
  }
  return (
    <div className="pm-tree" data-testid="recent-list">
      {items.map((item) => (
        <button
          key={item.root}
          type="button"
          className="pm-row recent"
          data-testid={`recent-${item.name}`}
          data-root={item.root}
          title={`打开 ${item.root}`}
          onClick={() => onOpen(item.root)}
        >
          <span className="pm-row-ico">
            <ProjectFolderIcon size={18} />
          </span>
          <span className="pm-row-main">
            <span className="pm-row-name">{item.name}</span>
            <span className="pm-row-path">{item.root}</span>
          </span>
          <span className="pm-row-time">{timeLabel(item.at)}</span>
        </button>
      ))}
    </div>
  );
}