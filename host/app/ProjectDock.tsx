// 标题栏里的「工程」胶囊 + 下拉 dock（像 Windows 托盘弹出的小面板，浮在内容上不推挤布局）。
// 只负责展开/收起与三个工程级动作；真正弹 modal 由 AppShell 接管。
import { useEffect, useRef, useState } from 'react';
import { projectNameOf } from '../recent-projects.ts';
import { FolderIcon } from './modal/ExplorerIcons.tsx';
import type { Mode } from './modal/modes.ts';

const ICON_OPEN = 'M2 5.2V4a1 1 0 0 1 1-1h3.2l1.3 1.5H13a1 1 0 0 1 1 1v1M2.4 6.7h11.8l-1 5.6H1.4z';
const ICON_NEW = 'M8 3.2v9.6M3.2 8h9.6';
const ICON_SAVE = 'M5.2 2.8h5.6l2 2v7.4a1 1 0 0 1-1 1H4.2a1 1 0 0 1-1-1V3.8a1 1 0 0 1 1-1zM5.2 2.8v3.2h4.2V2.8M5 12.8V8.9h6v3.9';

function DockIcon({ path }: { readonly path: string }) {
  return (
    <svg className="project-dock-ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Chevron({ open }: { readonly open: boolean }) {
  return (
    <svg className={open ? 'project-pill-chev on' : 'project-pill-chev'} width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      <path d="M2 3.6L5 6.6l3-3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ProjectDock({
  root,
  onAction,
}: {
  readonly root: string | null;
  readonly onAction: (mode: Mode) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: PointerEvent): void => {
      if (wrapRef.current !== null && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    addEventListener('pointerdown', onDown, true);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('pointerdown', onDown, true);
      removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (mode: Mode): void => {
    setOpen(false);
    onAction(mode);
  };

  return (
    <div className="project-menu" ref={wrapRef}>
      <button
        type="button"
        className={open ? 'project-pill on' : 'project-pill'}
        data-testid="project-dock-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        title={root === null ? '工程：打开或新建工程' : `工程：${root}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <FolderIcon size={13} />
        <span>工程</span>
        <Chevron open={open} />
      </button>

      {open ? (
        <div className="project-dock" data-testid="project-dock" role="menu" aria-label="工程操作">
          <div className="project-dock-head">
            <span className="project-dock-kicker">当前工程</span>
            <strong>{root === null ? '还没有打开工程' : projectNameOf(root)}</strong>
            <span className="project-dock-path" title={root ?? ''}>{root ?? '选一个工程文件夹开始'}</span>
          </div>
          <div className="project-dock-sep" role="separator" />
          <button type="button" className="project-dock-item" role="menuitem" data-testid="project-action-open" onClick={() => pick('open')}>
            <DockIcon path={ICON_OPEN} />
            <span className="project-dock-copy"><b>打开工程…</b><em>从最近记录或文件夹里选</em></span>
          </button>
          <button type="button" className="project-dock-item" role="menuitem" data-testid="project-action-new" onClick={() => pick('new')}>
            <DockIcon path={ICON_NEW} />
            <span className="project-dock-copy"><b>新建工程…</b><em>挑一个空文件夹作为工程根</em></span>
          </button>
          <button
            type="button"
            className="project-dock-item"
            role="menuitem"
            data-testid="project-action-saveAs"
            disabled={root === null}
            title={root === null ? '先打开一个工程再另存' : '把当前工程整份拷到空目录'}
            onClick={() => pick('saveAs')}
          >
            <DockIcon path={ICON_SAVE} />
            <span className="project-dock-copy"><b>另存工程…</b><em>复制整份工程到新目录</em></span>
          </button>
        </div>
      ) : null}
    </div>
  );
}