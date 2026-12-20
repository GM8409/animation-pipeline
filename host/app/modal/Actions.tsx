// 工程 modal 底部动作区：打开当前目录 / 在空目录新建 / 另存到空目录。
// 判据仍然后端说了算（/init 只写空目录、/export 不许落工程内），这里只决定按钮能不能按。
import type { Mode } from './modes.ts';

export interface ActionsProps {
  readonly mode: Mode;
  readonly isProject: boolean;
  readonly canInit: boolean;
  readonly title: string;
  readonly out: string;
  readonly busy: boolean;
  readonly onTitle: (title: string) => void;
  readonly onOut: (out: string) => void;
  readonly onOpenHere: () => void;
  readonly onInitHere: () => void;
  readonly onExport: () => void;
}

export function Actions(props: ActionsProps) {
  const { mode, busy } = props;
  if (mode === 'open') {
    return props.isProject ? (
      <div className="pm-actions">
        <span className="pm-actions-note">当前目录就是一个工程</span>
        <button type="button" className="pm-btn primary" data-testid="open-here" disabled={busy} onClick={props.onOpenHere}>
          打开这个工程
        </button>
      </div>
    ) : (
      <p className="pm-hint">这里还不是工程：可以在空目录里新建，或进入下一级。</p>
    );
  }

  if (mode === 'new') {
    return props.canInit ? (
      <div className="pm-actions">
        <label className="pm-field">
          <span>片名</span>
          <input aria-label="标题" placeholder="给这部片起个名字" value={props.title} onChange={(event) => props.onTitle(event.target.value)} />
        </label>
        <button
          type="button"
          className="pm-btn primary"
          data-testid="init-here"
          disabled={busy || props.title.trim() === ''}
          onClick={props.onInitHere}
        >
          在这里新建工程
        </button>
      </div>
    ) : (
      <p className="pm-hint">这个目录不是空的：新建只写空目录（不覆盖别人的东西）。</p>
    );
  }

  return (
    <div className="pm-actions">
      <label className="pm-field">
        <span>另存到</span>
        <input
          aria-label="输出路径"
          placeholder="空目录的完整路径"
          value={props.out}
          onChange={(event) => props.onOut(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="pm-btn primary"
        data-testid="export-project"
        disabled={busy || props.out.trim() === ''}
        onClick={props.onExport}
      >
        另存到这里
      </button>
    </div>
  );
}