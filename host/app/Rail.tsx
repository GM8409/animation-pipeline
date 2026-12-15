// F11-1 · 左侧竖条：管"打开哪个面板"，不是管模式
//
// UI v2（④）：纯图标 48 竖条，写法与绘画台 `PaintRailBar.tsx` 的 PaintRail 同一套——
// 图标 16×16 线性描边、计数做右下角小角标，文字只留原生 title + aria-label。
// **模式不在这里**——以前三个模式键挤在 40px 竖条里，字是竖排的；draw 的模式在画布顶上的工具条（见 `ToolBar.tsx`）。
export type SideView = 'projects' | 'layers';

/** 竖条图标：14px、线性、currentColor——跟着按钮的选中态变色，不用另给一套。 */
function Icon({ path }: { readonly path: string }) {
  return (
    <svg className="rail-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const ICON_CLIP = 'M2.5 3.5h11v9h-11zM2.5 6h11M2.5 10h11M5 3.5v2.5M8 3.5v2.5M11 3.5v2.5M5 10v2.5M8 10v2.5M11 10v2.5';
const ICON_LAYERS = 'M8 2.2l5.5 3-5.5 3-5.5-3zM2.5 8.6l5.5 3 5.5-3M2.5 11.4l5.5 3 5.5-3';
const ICON_OPEN = 'M2.5 4.5h4l1.2 1.5h5.8v6.5h-11zM2.5 6h11';
const ICON_PAINT = 'M3 13c2.5 0 3-1.5 3-3l5.2-5.2a1.6 1.6 0 00-2.2-2.2L3.8 7.8C3.8 9.8 3 13 3 13z';

export function Rail({
  view,
  onView,
  onOpen,
  onPaint,
  onToggle,
  open,
  count,
}: {
  readonly view: SideView;
  readonly onView: (next: SideView) => void;
  /** 打开另一个工程（draw 的 `railProjects` 的"工程列表…"那一支）：回到目录选择。 */
  readonly onOpen: () => void;
  /** 去绘画台做素材（同一 app 的另一页；工程与 writer 跟着走）。 */
  readonly onPaint: () => void;
  readonly onToggle: () => void;
  /** 侧栏是否展开（收起后只剩这条竖条）。 */
  readonly open: boolean;
  /** 素材数量：画在"素材"按钮右下角小角标，与 draw 的图层计数同义。 */
  readonly count: number;
}) {
  return (
    <nav className="rail48" aria-label="面板" data-testid="rail">
      <button
        type="button"
        className="rail48__item"
        data-testid="rail-projects"
        data-on={open && view === 'projects' ? '1' : '0'}
        title="段与素材：这一部片的段，以及从工程引入素材造实例"
        aria-label="段与素材"
        onClick={() => onView('projects')}
      >
        <Icon path={ICON_CLIP} />
        <span className="rail48__badge">{count}</span>
      </button>
      <button
        type="button"
        className="rail48__item"
        data-testid="rail-layers"
        data-on={open && view === 'layers' ? '1' : '0'}
        title="图层管理器：这一段的实例（一个素材一个实例，不展开部件 / 骨）"
        aria-label="图层（本段实例）"
        onClick={() => onView('layers')}
      >
        <Icon path={ICON_LAYERS} />
      </button>
      <button
        type="button"
        className="rail48__item"
        data-testid="rail-open"
        title="打开另一个工程（回到目录选择）"
        aria-label="打开另一个工程"
        onClick={onOpen}
      >
        <Icon path={ICON_OPEN} />
      </button>
      <button
        type="button"
        className="rail48__item"
        data-testid="rail-paint"
        title="去绘画台：做这一部片要用的素材（骨 / 部件 / 绑定都在那边）"
        aria-label="去绘画台做素材"
        onClick={onPaint}
      >
        <Icon path={ICON_PAINT} />
      </button>
      <span className="rail48__gap" />
      <button
        type="button"
        className="rail48__item"
        data-testid="rail-toggle"
        title={open ? '收起主侧栏' : '展开主侧栏'}
        aria-label={open ? '收起主侧栏' : '展开主侧栏'}
        onClick={onToggle}
      >
        <span className="rail48__toggle-word">{open ? '收起' : '展开'}</span>
      </button>
    </nav>
  );
}
