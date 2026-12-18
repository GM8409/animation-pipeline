// B8e · 绘画台的壳零件：竖条 / 工具条 / 状态行
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
//
// P2：工具条入参 → `paint-toolbar-model.ts`；三组按钮 → `ToolbarGroups.tsx`；
// 三个坞（`PaintDocks` 等）已搬去 `PaintChrome.tsx`，这个文件里那批死 import 一并删掉。
export type PaintView = 'assets' | 'layers' | 'clips';

import { ProjectModal } from '../../app/ProjectModal.tsx';
import { BrushButton, EditSession, EditTools, ModeButtons, ObjectTools, SkeletonTools, ToolbarSep } from './ToolbarGroups.tsx';
import { RailItem } from '../../components/atoms/RailItem.tsx';
import type { PaintToolbarProps } from './paint-toolbar-model.ts';

export { PaintStage } from '../canvas/PaintStage.tsx';

export function PaintPicker({
  mode,
  root,
  onDone,
  onClose,
}: {
  readonly mode: 'open' | 'new';
  readonly root: string | null;
  readonly onDone: (root: string) => void;
  readonly onClose: () => void;
}) {
  return (
    <div className="paint-modal" data-testid="paint-picker">
      <button type="button" className="paint-modal-close" data-testid="picker-close" onClick={onClose}>
        关闭
      </button>
      <ProjectModal key={mode} root={root} initialMode={mode} onOpen={onDone} />
    </div>
  );
}

/**
 * 竖条图标：14px、线性、`currentColor`——跟着按钮的选中态变色，不用另给一套。
 * 只做这四个：多一个图标就要多一条维护；draw 竖条也只有四行。
 */
function Icon({ path }: { readonly path: string }) {
  return (
    <svg className="rail-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const ICON_NEW = 'M8 3v10M3 8h10';
const ICON_OPEN = 'M2.5 4.5h4l1.2 1.5h5.8v6.5h-11zM2.5 6h11';
/** 素材：一张画框（山 + 太阳）。原来跟「打开」一样是个文件夹，收成 52px 图标条后两个并排认不出来。 */
const ICON_ASSETS = 'M2.5 3.5h11v9h-11zM2.5 10.2l3.1-3.1 2.5 2.5 1.8-1.8 3.1 3.1M11 5.2a1 1 0 1 0 0 2a1 1 0 1 0 0-2';
const ICON_LAYERS = 'M8 2.2l5.5 3-5.5 3-5.5-3zM2.5 8.6l5.5 3 5.5-3M2.5 11.4l5.5 3 5.5-3';
/** 胶片：两排孔 + 中间画格。 */
const ICON_CLIP = 'M2.5 3.5h11v9h-11zM2.5 6h11M2.5 10h11M5 3.5v2.5M8 3.5v2.5M11 3.5v2.5M5 10v2.5M8 10v2.5M11 10v2.5';

/**
 * 主侧栏（draw 的 `.rail`）：172px 带字，能收成 52px 图标条。
 *
 * 分组照用户 2026-12-17 的口径：
 *   新建 / 打开      —— 工程级（工程只是一个文件夹，这里没有工程清单）
 *   ──── 分隔 ────
 *   素材 / 图层 / 剪辑 —— 页内
 * 点「素材 / 图层」时若副栏是收着的，会把它摊开（draw 的 `toggleSideView` 语义：
 * 点同一个入口收起、点另一个入口直接切内容——收起交给副栏底部的按钮）。
 */
export function PaintRail({
  open,
  view,
  area,
  mini,
  onView,
  onToggleRail,
  onClip,
  onClips,
  onNewProject,
  onOpenProject,
}: {
  readonly open: boolean;
  readonly view: PaintView;
  /** 当前工作区：'paint' 素材台面 / 'clip' 剪辑区（空白画布，不再跳旧剪辑 URL）。 */
  readonly area: 'paint' | 'clip';
  /** 素材件数：竖条上不显示（draw 的 rail 没有角标，收成 52px 图标条后数字只会挤在图外）。 */
  readonly count?: number;
  /** 主侧栏是否已收成 52px 图标条。 */
  readonly mini: boolean;
  readonly onView: (next: PaintView) => void;
  /** 收 / 放主侧栏本身（draw 的 `railToggle`）。 */
  readonly onToggleRail: () => void;
  /** 进剪辑区：在绘画台里切到空白画布（不再跳转旧剪辑页）。 */
  readonly onClip: () => void;
  /** 片段：展开副栏的片段清单（clip 列表）。 */
  readonly onClips: () => void;
  /** 新建工程：挑一个空文件夹当工程根（工程只是一个文件夹，没有工程列表）。 */
  readonly onNewProject: () => void;
  /** 打开工程：挑一个已有工程文件夹。 */
  readonly onOpenProject: () => void;
}) {
  return (
    <nav className="rail" data-testid="paint-rail">
      <div className="rail-brand" title="绘画台">
        <span className="rail-logo">绘</span>
        <span className="rail-name">绘画台</span>
      </div>
      <div className="rail-items">
        {/* 上半：工程级。新建 / 打开都落到文件夹选择上 */}
        <RailItem testId="paint-new-project" label="新建" ariaLabel="新建工程" path={ICON_NEW} title="新建工程：挑一个文件夹当工程根（工程就是一个文件夹，再自己建素材）" onClick={onNewProject} />
        <RailItem testId="paint-open-project" label="打开" ariaLabel="打开工程" path={ICON_OPEN} title="打开工程：挑一个已有工程文件夹" onClick={onOpenProject} />
        <div className="rail-sep" role="separator" />
        {/* 下半：页内。素材 / 剪辑各带一个缩进的子项（图层 / 片段）；主侧栏收成 mini 时子项隐藏，只留父项 */}
        <RailItem testId="paint-assets" label="素材" ariaLabel="素材" path={ICON_ASSETS} on={area === 'paint' && open && view === 'assets'} title="素材：这一部片用到的原型（一份素材一张骨）· Ctrl+B 收放左栏" onClick={() => onView('assets')} />
        <div className="rail-child" data-testid="paint-rail-assets-children">
          <RailItem testId="paint-layers" label="图层" ariaLabel="图层" path={ICON_LAYERS} on={area === 'paint' && open && view === 'layers'} title="图层：这份素材的部件与骨（素材的子项）" onClick={() => onView('layers')} />
        </div>
        <RailItem testId="paint-clip" label="剪辑" ariaLabel="剪辑" path={ICON_CLIP} on={area === 'clip' && !(open && view === 'clips')} title="剪辑：展开一块空白画布（片段见下面的子项）" onClick={onClip} />
        <div className="rail-child" data-testid="paint-rail-clip-children">
          <RailItem testId="paint-clips" label="片段" ariaLabel="片段" path={ICON_CLIP} on={area === 'clip' && open && view === 'clips'} title="片段：工程里的 clip 清单" onClick={onClips} />
        </div>
      </div>
      <div className="rail-spacer" />
      <div className="rail-foot">
        <button type="button" className="rail-toggle" data-testid="paint-rail-toggle" title={mini ? '展开主侧栏' : '收起主侧栏'} aria-label={mini ? '展开主侧栏' : '收起主侧栏'} onClick={onToggleRail}>
          {mini ? '›' : '‹'}
        </button>
      </div>
    </nav>
  );
}

/** 版面零件：**已删**。原来的"素材树收起后画布左缘的 12px 展开把手"是旧版右栏占一列时留下的，
 *  照 draw 之后副栏收起是滑到主侧栏底下（`.panel-closed`），展开入口就是竖条上的「素材 / 图层」，
 *  再留一条竖把手只会变成左栏与画布之间一道白条（2026-12-16 截图里最刺眼的那个）。
 *  这里保留同名导出为 null，免得别处的 import 一起炸。 */
export function PaintLayoutChrome(): null {
  return null;
}

/** 工具条：按 draw 的 `.tools` 五组顺序摆（对象态 / 编辑态 / 编辑会话 / 骨架态 / 恒显示），
 *  最后一组是「面板」下拉。状态句在底部 `.hint`，不占这里。 */
export function PaintToolbar(props: PaintToolbarProps) {
  const { skeleton, edit, current, part, editSub, dirty, undoBusy, bindPick = false } = props;
  const canUndo = props.canUndo ?? true;
  const canRedo = props.canRedo ?? false;
  return (
    <div className="tools" data-testid="paint-toolbar">
      {/* 1) 模式组：对象 / 编辑 / 骨架 */}
      <div className="tgroup">
        <ModeButtons skeleton={skeleton} edit={edit} editAction={props.editAction} onSkeleton={props.onSkeleton} onEdit={props.onEdit} />
      </div>
      {/* 2) 对象态：选择 / 创建 / 绑定（draw 的 #objectTools） */}
      {!skeleton && !edit ? (
        <div className="tgroup">
          <ObjectTools
            createOn={props.createOn ?? (props.createTool !== null && props.createTool !== undefined)}
            bindPick={bindPick}
            bindAction={props.bindAction}
            part={part}
            brushOn={props.brushOn === true}
            onSelect={props.onSelect ?? (() => undefined)}
            onCreate={props.onCreate ?? (() => undefined)}
            onBind={props.onBind ?? (() => undefined)}
          />
        </div>
      ) : null}
      {/* 3) 编辑态：点 / 线 / 面 / 骨架 / 引力场 / 归点笔刷（draw 的 #editTools） */}
      {edit ? (
        <div className="tgroup">
          <EditTools
            editSub={editSub}
            subLocked={props.subLocked ?? false}
            fieldOn={props.fieldOn ?? false}
            weight={props.weight}
            onSub={props.onSub}
            onField={props.onField ?? (() => undefined)}
            onWeight={() => props.weight?.toggle()}
          />
        </div>
      ) : null}
      {/* 4) 编辑会话：完成 / 取消（draw 单独一组，不能和工具混在一起） */}
      {edit ? (
        <div className="tgroup">
          <EditSession dirty={dirty} onDone={props.onDone} onCancel={props.onCancel} />
        </div>
      ) : null}
      {/* 5) 骨架态：骨架树 / 姿态（draw 的 #skeletonTools） */}
      {skeleton ? (
        <div className="tgroup">
          <SkeletonTools tab={props.skeletonTab ?? 'pose'} onTab={props.onSkeletonTab ?? (() => undefined)} />
        </div>
      ) : null}
      {/* 6) 恒显示：手绘 / 撤销 / 重做 / 适配（draw 里就是这一组） */}
      <div className="tgroup">
        <BrushButton on={props.brushOn === true} target={props.brushTarget ?? null} onToggle={props.onBrush ?? (() => undefined)} />
        <button type="button" className="brush" data-testid="paint-undo" disabled={undoBusy || !canUndo} title={edit ? '撤销一步（只退当前编辑会话，不出编辑）' : canUndo ? '撤销上一步（Ctrl+Z）' : '没有可撤销的步骤（Ctrl+Z）'} onClick={props.onUndo}>
          撤销
        </button>
        <button type="button" className="brush" data-testid="paint-redo" disabled={!canRedo} title={canRedo ? '重做一步（Ctrl+Shift+Z / Ctrl+Y）' : '没有可重做的步骤'} onClick={props.onRedo ?? (() => undefined)}>
          重做
        </button>
        <button type="button" className="brush" data-testid="paint-fit" title="适配素材（双击画布同一条）" onClick={props.onFit}>
          适配
        </button>
      </div>
      {props.dockMenu === undefined ? null : (
        <div className="tgroup">{props.dockMenu}</div>
      )}
      {/* 面包屑与「已选」不再占工具条：draw 的画布工具只放动作，状态在底部 hint 里 */}
      <span hidden data-testid="paint-select" />
      <span hidden data-testid="paint-breadcrumb">{current === null ? '没有素材' : part === null ? current : `${current} · ${part}`}</span>
      <span hidden data-testid="paint-selected">已选 {props.selected} 项</span>
    </div>
  );
}

/** 画布左下角的提示行（draw 的 `.hint` 同位）：一段操作提示 + 一句刚落下的结果。 */
export function PaintStatusBar({ hint, status }: { readonly hint: string; readonly status: string }) {
  return (
    <div className="hint" data-testid="paint-status">
      <b>{hint}</b>
      <span> · {status}</span>
    </div>
  );
}
