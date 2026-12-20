// 路径面板的目录列（右侧文件夹树的一层）：带文件夹 / 工程 SVG 图标。
//
// "进目录"与"打开工程"仍是同一个点击的两个后果：open 模式下点含 `project.json`
// 的目录 = 打开它，点别的 = 进去；其他模式点任何目录都是进去。
import { ChevronIcon, FolderIcon, ProjectFolderIcon } from './ExplorerIcons.tsx';
import type { DirEntry } from '../../store/fsClient.ts';

export interface DirListProps {
  readonly entries: readonly DirEntry[];
  readonly isOpen: boolean;
  readonly onEnter: (name: string) => void;
  readonly onOpen: (name: string) => void;
}

export function DirList({ entries, isOpen, onEnter, onOpen }: DirListProps) {
  return (
    <div className="pm-tree" data-testid="dir-list" role="tree" aria-label="文件夹">
      {entries.length === 0 ? (
        <div className="pm-empty">
          <FolderIcon size={24} />
          <strong>这个目录下没有子目录</strong>
          <span>可以直接在这里新建工程。</span>
        </div>
      ) : (
        entries.map((entry) => {
          const openable = isOpen && entry.hasProject;
          const activate = (): void => (openable ? onOpen(entry.name) : onEnter(entry.name));
          return (
            <div
              key={entry.name}
              role="treeitem"
              tabIndex={0}
              className={entry.hasProject ? 'pm-row project' : 'pm-row'}
              data-testid={`dir-${entry.name}`}
              data-project={entry.hasProject ? '1' : '0'}
              title={openable ? `打开工程 ${entry.name}` : `进入 ${entry.name}`}
              onClick={activate}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  activate();
                }
              }}
            >
              <span className="pm-row-ico">
                {entry.hasProject ? <ProjectFolderIcon size={18} /> : <FolderIcon size={17} />}
              </span>
              <span className="pm-row-name">{entry.name}</span>
              {entry.hasProject ? <span className="pm-tag">工程</span> : null}
              <span className="pm-row-act">
                {openable ? <span className="pm-open-hint">打开</span> : <ChevronIcon dir="right" size={13} />}
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}