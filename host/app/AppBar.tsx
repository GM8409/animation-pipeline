// 应用标题栏：品牌 + 工程胶囊（下拉 dock）+ 绘画/剪辑区域切换 + 当前工程路径。
// 从 AppShell 拆出，让壳函数留在 80 行以内；所有回调由壳传入。
import { ProjectDock } from './ProjectDock.tsx';
import type { Mode } from './modal/modes.ts';

export type Area = 'paint' | 'clip';

export function AppBar({
  root,
  area,
  onPick,
  onModal,
}: {
  readonly root: string | null;
  readonly area: Area;
  readonly onPick: (next: Area) => void;
  readonly onModal: (mode: Mode) => void;
}) {
  return (
    <header className="anim-bar" data-testid="app-titlebar">
      <span className="anim-brand">anim</span>
      <ProjectDock root={root} onAction={onModal} />
      <nav className="anim-tabs" aria-label="区域">
        <button type="button" data-testid="area-paint" className={area === 'paint' ? 'on' : ''} onClick={() => onPick('paint')}>
          绘画
        </button>
        <button type="button" data-testid="area-clip" className={area === 'clip' ? 'on' : ''} onClick={() => onPick('clip')}>
          剪辑
        </button>
      </nav>
      <span className="anim-root" title={root ?? ''}>
        {root ?? '未打开工程'}
      </span>
    </header>
  );
}