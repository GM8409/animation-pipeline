// 工程 modal 主体：左位置导航 + 右资源区（路径条 / 目录树或最近列表 / 底部动作）。
import { ExplorerNav, type ExplorerSection } from './ExplorerNav.tsx';
import { PathRow } from './PathRow.tsx';
import { DirList } from './DirList.tsx';
import { RecentList } from './RecentList.tsx';
import { Actions } from './Actions.tsx';
import { ClockIcon, MonitorIcon } from './ExplorerIcons.tsx';
import type { RecentProject } from '../../recent-projects.ts';
import type { ProjectPanel } from '../hooks/useProjectModal.ts';

function LoadingRows() {
  return (
    <div className="pm-loading" aria-label="正在读取目录">
      <span /><span /><span />
    </div>
  );
}

export function ProjectModalBody({
  panel,
  section,
  recent,
  onSection,
  onEnterName,
  onOpenName,
}: {
  readonly panel: ProjectPanel;
  readonly section: ExplorerSection;
  readonly recent: readonly RecentProject[];
  readonly onSection: (next: ExplorerSection) => void;
  readonly onEnterName: (name: string) => void;
  readonly onOpenName: (name: string) => void;
}) {
  const listing = panel.listing;
  const entries = listing?.entries ?? [];
  return (
    <div className="pm-body">
      <ExplorerNav section={section} recentCount={recent.length} onSelect={onSection} />
      <div className="pm-main">
        {section === 'recent' ? (
          <div className="pm-toolbar">
            <div className="pm-crumbs">
              <span className="pm-crumb-root"><ClockIcon size={14} />最近</span>
            </div>
            <span className="pm-count">{recent.length} 个工程</span>
          </div>
        ) : (
          <PathRow listing={listing} loading={panel.loading} onEnter={panel.enter} section={section} count={entries.length} />
        )}
        {section === 'computer' ? (
          <div className="pm-banner">
            <MonitorIcon size={14} />
            此电脑只列出 writer 授权的工程根目录下的文件夹，不会越出该目录。
          </div>
        ) : null}
        <div className="pm-scroll">
          {section === 'recent' ? (
            <RecentList items={recent} onOpen={panel.open} />
          ) : panel.loading ? (
            <LoadingRows />
          ) : (
            <DirList entries={entries} isOpen={panel.mode === 'open'} onEnter={onEnterName} onOpen={onOpenName} />
          )}
        </div>
        <footer className="pm-foot">
          {section === 'recent' ? (
            <p className="pm-hint">
              {panel.mode === 'open'
                ? '点一条最近工程直接打开；要选其他目录请切到「默认工程」或「此电脑」。'
                : '要新建或另存工程，请切到「默认工程」或「此电脑」挑一个空目录。'}
            </p>
          ) : (
            <Actions
              mode={panel.mode}
              isProject={listing?.isProject ?? false}
              canInit={listing?.canInit ?? false}
              title={panel.title}
              out={panel.out}
              busy={panel.busy}
              onTitle={panel.setTitle}
              onOut={panel.setOut}
              onOpenHere={panel.onOpenHere}
              onInitHere={panel.onInitHere}
              onExport={panel.onExport}
            />
          )}
          {panel.shown === null ? null : (
            <p className="pm-error" data-testid="modal-error" role="alert">{panel.shown}</p>
          )}
        </footer>
      </div>
    </div>
  );
}