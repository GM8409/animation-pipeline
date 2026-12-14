// F11-1 · 左侧竖条：管"打开哪个面板"，不是管模式
//
// 抄 draw 的 `aside.rail#rail`：`railNew`（新建素材）/ `railProjects`（选择素材）/
// `railLayers`（图层管理器）/ `railToggle`（收起主侧栏）。**模式不在这里**——
// 以前三个模式键挤在 40px 竖条里，字是竖排的；draw 的模式在画布顶上的工具条（见 `ToolBar.tsx`）。
//
// 我们暂时没有"新建素材"这项能力（draw 的 railNew 会开一份新工程；我们新建原型的入口还在
// 侧栏的"＋ kind"里），所以这一条**先不放**——不放按钮比放一个点了没反应的按钮好。
export type SideView = 'projects' | 'layers';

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
  /** 素材数量：画在"素材"旁边，与 draw 的图层计数同义。 */
  readonly count: number;
}) {
  return (
    <nav className="rail" aria-label="面板" data-testid="rail">
      <div className="rail-title">
        <span>剪辑 · 排片子</span>
      </div>
      <button
        type="button"
        data-testid="rail-projects"
        data-on={open && view === 'projects' ? '1' : '0'}
        title="段与素材：这一部片的段，以及从工程引入素材造实例"
        onClick={() => onView('projects')}
      >
        段与素材 <span className="rail-count">{count}</span>
      </button>
      <button
        type="button"
        data-testid="rail-layers"
        data-on={open && view === 'layers' ? '1' : '0'}
        title="图层管理器：这一段的实例（一个素材一个实例，不展开部件 / 骨）"
        onClick={() => onView('layers')}
      >
        图层（本段实例）
      </button>
      <button type="button" data-testid="rail-open" title="打开另一个工程（回到目录选择）" onClick={onOpen}>
        打开…
      </button>
      <button type="button" data-testid="rail-paint" title="去绘画台：做这一部片要用的素材（骨 / 部件 / 绑定都在那边）" onClick={onPaint}>
        绘画 · 做素材 →
      </button>
      <span className="rail-gap" />
      <button type="button" data-testid="rail-toggle" title={open ? '收起主侧栏' : '展开主侧栏'} onClick={onToggle}>
        {open ? '⟨ 收起' : '⟩ 展开'}
      </button>
    </nav>
  );
}
