// 工程 modal 顶栏：标题 + 模式页签 + 内嵌右上角关闭 X（带 SVG，按钮就在 modal 卡片内）。
import { ModeTabs } from './ModeTabs.tsx';
import { CloseIcon, FolderIcon } from './ExplorerIcons.tsx';
import { MODES } from './modes.ts';
import type { Mode } from './modes.ts';

const MODE_TITLE = { open: '打开工程', new: '新建工程', saveAs: '另存工程' } as const;

export function ProjectModalHead({
  mode,
  onSwitch,
  onClose,
}: {
  readonly mode: Mode;
  readonly onSwitch: (next: Mode) => void;
  readonly onClose?: () => void;
}) {
  const hint = MODES.find((item) => item.id === mode)?.hint ?? '';
  return (
    <header className="pm-head">
      <div className="pm-head-title">
        <span className="pm-app-ico"><FolderIcon size={18} /></span>
        <div>
          <h2>{MODE_TITLE[mode]}</h2>
          <p>{hint}</p>
        </div>
      </div>
      <ModeTabs mode={mode} onSwitch={onSwitch} />
      {onClose === undefined ? null : (
        <button type="button" className="pm-close" data-testid="project-modal-close" aria-label="关闭" title="关闭 (Esc)" onClick={onClose}>
          <CloseIcon size={16} />
        </button>
      )}
    </header>
  );
}