// 右侧顶部工具条：上一级 + 位置面包屑（根位置静态文字 + 当前路径）。
// 当前路径仍挂在 `data-testid="cwd"` 上，textContent 保持纯路径（测试与调试都靠它）。
import { ArrowUpIcon, ChevronIcon, FolderIcon, MonitorIcon } from './ExplorerIcons.tsx';
import type { Listing } from '../../store/fsClient.ts';

export function PathRow({
  listing,
  loading,
  onEnter,
  section = 'default',
  count,
}: {
  readonly listing: Listing | null;
  readonly loading: boolean;
  readonly onEnter: (path: string) => void;
  readonly section?: 'default' | 'computer';
  readonly count?: number;
}) {
  const rootLabel = section === 'computer' ? '此电脑' : '默认工程';
  return (
    <div className="pm-toolbar">
      <button
        type="button"
        className="pm-up"
        data-testid="up"
        disabled={listing?.parent == null}
        title="上一级"
        onClick={() => {
          if (listing?.parent != null) onEnter(listing.parent);
        }}
      >
        <ArrowUpIcon size={14} />
        <span>上一级</span>
      </button>
      <div className="pm-crumbs" title={listing?.path ?? ''}>
        <span className="pm-crumb-root">
          {section === 'computer' ? <MonitorIcon size={14} /> : <FolderIcon size={14} />}
          {rootLabel}
        </span>
        <ChevronIcon dir="right" size={12} />
        <span className="pm-cwd" data-testid="cwd">
          {loading ? '…' : (listing?.path ?? '（拿不到路径）')}
        </span>
      </div>
      {count === undefined ? null : <span className="pm-count">{count} 个文件夹</span>}
    </div>
  );
}