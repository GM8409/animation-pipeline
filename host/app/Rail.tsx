// F11-1 · 左侧竖条：管"打开哪个面板"，不是管模式
//
// 观感照绘画台的 draw `.rail`（app.css 34–163）：172px 图标 + 文字，品牌位在顶，
// 收起成 52px 图标条（rail-mini）。结构与 PaintRailBar 的 PaintRail 同一套：
// rail-brand / rail-items / rail-spacer / rail-foot > rail-toggle。
// **模式不在这里**——以前三个模式键挤在 40px 竖条里，字是竖排的；draw 的模式在画布顶上的工具条（见 `ToolBar.tsx`）。
//
// 2026-12-17：双层侧栏（照 draw `.leftdock` = `.rail` + `.side.left`）。
// 竖条只选"哪一栏"并显示主/副栏的开合；副栏内容在同级的 `ClipSide` 里。
import { RailItem } from '../components/atoms/RailItem.tsx';

export type SideView = 'projects' | 'layers';

const ICON_CLIP = 'M2.5 3.5h11v9h-11zM2.5 6h11M2.5 10h11M5 3.5v2.5M8 3.5v2.5M11 3.5v2.5M5 10v2.5M8 10v2.5M11 10v2.5';
/** 素材：一张画框（山 + 太阳）——与绘画台「素材」同一个图标。 */
const ICON_ASSETS = 'M2.5 3.5h11v9h-11zM2.5 10.2l3.1-3.1 2.5 2.5 1.8-1.8 3.1 3.1M11 5.2a1 1 0 1 0 0 2a1 1 0 1 0 0-2';
const ICON_OPEN = 'M2.5 4.5h4l1.2 1.5h5.8v6.5h-11zM2.5 6h11';
const ICON_PAINT = 'M3 13c2.5 0 3-1.5 3-3l5.2-5.2a1.6 1.6 0 00-2.2-2.2L3.8 7.8C3.8 9.8 3 13 3 13z';

export function Rail({
  view,
  onView,
  onOpen,
  onPaint,
  onToggle,
  open,
  mini,
  panelOpen,
  count,
}: {
  readonly view: SideView;
  readonly onView: (next: SideView) => void;
  /** 打开另一个工程（draw 的 `railProjects` 的"工程列表…"那一支）：回到目录选择。 */
  readonly onOpen: () => void;
  /** 去绘画台做素材（同一 app 的另一页；工程与 writer 跟着走）。 */
  readonly onPaint: () => void;
  /** 收 / 放主竖条本身（172px 带字 ↔ 52px 图标条，draw 的 `railToggle`）。 */
  readonly onToggle: () => void;
  /** 主竖条是否展开带字（旧口径：`open:false` 等价收成图标条）。 */
  readonly open: boolean;
  /** 主竖条收成 52px 图标条；给了就以它为准，旧调用方只传 `open` 也兼容。 */
  readonly mini?: boolean;
  /** 左侧副栏是否展开（决定竖条哪一格高亮）；不给就跟 `open` 走。 */
  readonly panelOpen?: boolean;
  /** 素材数量：画在"段"按钮行尾（draw 的 `.tag`）。 */
  readonly count: number;
}) {
  const isMini = mini ?? !open;
  const sideShown = panelOpen ?? open;
  return (
    <nav className={`rail${isMini ? ' rail-mini' : ''}`} aria-label="面板" data-testid="rail">
      <div className="rail-brand" title="剪辑">
        <span className="rail-logo">剪</span>
        <span className="rail-name">剪辑</span>
      </div>
      <div className="rail-items">
        <RailItem testId="rail-projects" label="段" path={ICON_CLIP} badge={count} on={sideShown && view === 'projects'} title="段与素材：这一部片的段，以及从工程引入素材造实例" onClick={() => onView('projects')} />
        <RailItem testId="rail-layers" label="素材" path={ICON_ASSETS} on={sideShown && view === 'layers'} title="素材：本段实例（层级）与添加素材同一个清单" onClick={() => onView('layers')} />
        <RailItem testId="rail-open" label="打开" path={ICON_OPEN} title="打开工程：挑一个工程文件夹（app 不列工程清单，工程就是一个文件夹）" onClick={onOpen} />
        <RailItem testId="rail-paint" label="画笔" path={ICON_PAINT} title="去绘画台：做这一部片要用的素材（骨 / 部件 / 绑定都在那边）" onClick={onPaint} />
      </div>
      <div className="rail-spacer" />
      <div className="rail-foot">
        <button
          type="button"
          className="rail-toggle"
          data-testid="rail-toggle"
          aria-expanded={!isMini}
          aria-label={isMini ? '展开主侧栏' : '收起主侧栏'}
          title={isMini ? '展开主侧栏' : '收起主侧栏'}
          onClick={onToggle}
        >
          {isMini ? '›' : '‹'}
        </button>
      </div>
    </nav>
  );
}