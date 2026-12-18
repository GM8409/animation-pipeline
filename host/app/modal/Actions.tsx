// B3d · 面板底部：四种模式各自的"这一格能做什么"
//
// 判据来自后端而不是前端猜：`/init` 只写空目录、`/export project` 不许落在工程自己里
// 或非空目录——所以这里**只决定按钮能不能按**，不预先复述后端的拒绝理由。
// 真正被拒时把原话显示出来（那一句通常比我们编的更准）。
//
// 皮肤：这个弹层两页共用。剪辑页靠 `.btn` 上色（controls.css），绘画台靠 `.btns button`
// 上色（draw 的 part-lab.css）——所以按钮必须同时**带 `btn` 类**又**在 `btns` 容器里**，
// 两套 CSS 才都命中。输入框同理：外层 `.row` 才有 draw 的深底。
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
      <div className="btns">
        <button type="button" className="btn" data-testid="open-here" disabled={busy} onClick={props.onOpenHere}>
          打开这个工程
        </button>
      </div>
    ) : (
      <p className="note">这里还不是工程：可以在空目录里新建，或进入下一级。</p>
    );
  }

  if (mode === 'new') {
    return props.canInit ? (
      <>
        <label className="row">
          <span>片名</span>
          <input aria-label="标题" placeholder="片名" value={props.title} onChange={(event) => props.onTitle(event.target.value)} />
        </label>
        <div className="btns">
          <button type="button" className="btn" data-testid="init-here" disabled={busy || props.title.trim() === ''} onClick={props.onInitHere}>
            在这里新建工程
          </button>
        </div>
      </>
    ) : (
      <p className="note">这个目录不是空的：新建只写空目录（不覆盖别人的东西）。</p>
    );
  }

  const isFilm = mode === 'export';
  return (
    <>
      <label className="row">
        <span>路径</span>
        <input
          aria-label="输出路径"
          placeholder={isFilm ? '出片目录（默认 dist）' : '另存到（空目录）'}
          value={props.out}
          onChange={(event) => props.onOut(event.target.value)}
        />
      </label>
      <div className="btns">
        <button
          type="button"
          className="btn"
          data-testid={isFilm ? 'export-film' : 'export-project'}
          disabled={busy || props.out.trim() === ''}
          onClick={props.onExport}
        >
          {isFilm ? '导出成片' : '另存到这里'}
        </button>
      </div>
      {isFilm ? <p className="note">出片链路要到 B5c 才通：现在按会失败，失败原因照原文显示。</p> : null}
    </>
  );
}