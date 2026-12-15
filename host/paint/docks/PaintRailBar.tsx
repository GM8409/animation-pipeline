// B8e · 绘画台的壳零件：竖条 / 工具条 / 状态行
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
//
// P2：工具条入参 → `paint-toolbar-model.ts`；三组按钮 → `ToolbarGroups.tsx`；
// 三个坞（`PaintDocks` 等）已搬去 `PaintChrome.tsx`，这个文件里那批死 import 一并删掉。
export type PaintView = 'assets' | 'layers';

import { ProjectModal } from '../../app/ProjectModal.tsx';
import { BindButton, EditSubButtons, ModeButtons, ToolbarSep } from './ToolbarGroups.tsx';
import { msOf } from '../../components/ui/status-text.ts';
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
const ICON_ASSETS = 'M2.5 5h4l1.2 1.5h5.8v6.5h-11zM2.5 5v-1h3.2l1 1';
const ICON_LAYERS = 'M8 2.2l5.5 3-5.5 3-5.5-3zM2.5 8.6l5.5 3 5.5-3M2.5 11.4l5.5 3 5.5-3';
/** 胶片：两排孔 + 中间画格。 */
const ICON_CLIP = 'M2.5 3.5h11v9h-11zM2.5 6h11M2.5 10h11M5 3.5v2.5M8 3.5v2.5M11 3.5v2.5M5 10v2.5M8 10v2.5M11 10v2.5';

/** 左侧竖条 48（UI v2）：纯图标 + 原生 title 提示，计数做成右下角小角标（稿子 01 帧同款）。 */
export function PaintRail({
  open,
  view,
  count,
  onView,
  onToggle,
  onClip,
  onNewProto,
}: {
  readonly open: boolean;
  readonly view: PaintView;
  readonly count: number;
  readonly onView: (next: PaintView) => void;
  readonly onToggle: () => void;
  /** 去剪辑页（同一 app 的另一页；工程与 writer 跟着走）。 */
  readonly onClip: () => void;
  /** 在这个工程里**再**建一份空白素材（一份素材一张骨，不是给现有素材加骨）。 */
  readonly onNewProto: () => void;
}) {
  return (
    <nav className="rail48" aria-label="面板" data-testid="paint-rail">
      <button
        type="button"
        className="rail48__item"
        data-testid="paint-new-proto"
        title="新建素材：在这个工程里再建一份空白原型（0 骨 0 部件，再自己画）"
        aria-label="新建素材"
        onClick={onNewProto}
      >
        <Icon path={ICON_NEW} />
      </button>
      <button
        type="button"
        className="rail48__item"
        data-testid="paint-assets"
        data-on={open && view === 'assets' ? '1' : '0'}
        title="选择素材：这一部片用到的原型（一份素材一张骨）· Ctrl+B 收放素材树"
        aria-label="选择素材"
        onClick={() => onView('assets')}
      >
        <Icon path={ICON_ASSETS} />
        <span className="rail48__badge">{count}</span>
      </button>
      <button
        type="button"
        className="rail48__item"
        data-testid="paint-layers"
        data-on={open && view === 'layers' ? '1' : '0'}
        title="图层管理器：这份素材的部件与骨"
        aria-label="图层管理器"
        onClick={() => onView('layers')}
      >
        <Icon path={ICON_LAYERS} />
      </button>
      <button
        type="button"
        className="rail48__item"
        data-testid="paint-clip"
        title="去剪辑页：把这份素材放进片子里排（摆位 / 时间轴 / 行为）"
        aria-label="剪辑 · 排片子"
        onClick={onClip}
      >
        <Icon path={ICON_CLIP} />
      </button>
      <span className="rail48__gap" />
      <button
        type="button"
        className="rail48__item"
        data-testid="paint-toggle"
        title={open ? '收起素材树（Ctrl+B）' : '展开素材树（Ctrl+B）'}
        aria-label={open ? '收起素材树' : '展开素材树'}
        onClick={onToggle}
      >
        {open ? '‹' : '›'}
      </button>
    </nav>
  );
}

/** 版面零件：检查器左缘的拖宽把手 + 素材树收起后画布左缘的展开把手（UI v2）。 */
export function PaintLayoutChrome({
  dockW,
  treeOpen,
  onToggleTree,
}: {
  readonly dockW: { readonly width: number; readonly dragging: boolean; readonly onGripDown: (event: React.PointerEvent<HTMLElement>) => void };
  readonly treeOpen: boolean;
  readonly onToggleTree: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="grip-v"
        data-testid="paint-docks-grip"
        data-drag={dockW.dragging ? '1' : undefined}
        style={{ right: dockW.width }}
        title="拖动调整检查器宽度（260–360）"
        aria-label="调整检查器宽度"
        onPointerDown={dockW.onGripDown}
      />
      {treeOpen ? null : (
        <button type="button" className="tree-reopen" data-testid="paint-tree-reopen" title="展开素材树（Ctrl+B）" onClick={onToggleTree}>
          ›
        </button>
      )}
    </>
  );
}

/** 工具条：draw 的模式组 + 选择 + 已选计数 + 适配；状态句移到底部状态行。 */
export function PaintToolbar(props: PaintToolbarProps) {
  const { skeleton, edit, current, part, selected, editSub, dirty, undoBusy, bindPick = false } = props;
  const canUndo = props.canUndo ?? true;
  const canRedo = props.canRedo ?? false;
  return (
    <div className="toolbar" data-testid="paint-toolbar">
      <ModeButtons skeleton={skeleton} edit={edit} editAction={props.editAction} onSkeleton={props.onSkeleton} onEdit={props.onEdit} />
      <ToolbarSep />
      {edit ? (
        <EditSubButtons editSub={editSub} subLocked={props.subLocked ?? false} dirty={dirty} onSub={props.onSub} onDone={props.onDone} onCancel={props.onCancel} />
      ) : null}
      {/* 「选择」不是工具态：对象态点部件、编辑态点 / 线 / 面都由面决定，这里只是标出当前操作语义。
          以前做成 `data-on="1"` 恒真 + 空 onClick 的按钮，点了没反应，像坏开关（audit C6）。 */}
      <span
        data-testid="paint-select"
        title="选择不是开关：对象态点部件、编辑态点 / 线 / 面，随当前模式自动生效"
        style={{ padding: '2px 6px', color: 'var(--fg-dim)', border: '1px solid transparent' }}
      >
        选择
      </span>
      {!skeleton && !edit ? <BindButton part={part} bindPick={bindPick} bindAction={props.bindAction} onBind={props.onBind ?? (() => undefined)} /> : null}
      <span className="muted ml-8" data-testid="paint-breadcrumb">
        {current === null ? '没有素材' : part === null ? current : `${current} · ${part}`}
      </span>
      <span className="toolbar-gap" />
      <span className="muted" data-testid="paint-selected">
        已选 {selected} 项
      </span>
      <button type="button" data-testid="paint-undo" disabled={undoBusy || !canUndo} title={edit ? '撤销一步（只退当前编辑会话，不出编辑）' : canUndo ? '撤销上一步（Ctrl+Z）' : '没有可撤销的步骤（Ctrl+Z）'} onClick={props.onUndo}>
        撤销
      </button>
      <button type="button" data-testid="paint-redo" disabled={!canRedo} title={canRedo ? '重做一步（Ctrl+Shift+Z / Ctrl+Y）' : '没有可重做的步骤'} onClick={props.onRedo ?? (() => undefined)}>
        重做
      </button>
      <button type="button" data-testid="paint-fit" title="适配素材（双击画布同一条）" onClick={props.onFit}>
        适配
      </button>
    </div>
  );
}

/** 底部状态行：提示 / 结果 / 耗时三段（draw 的 hint / stats 同位）。 */
export function PaintStatusBar({ hint, status }: { readonly hint: string; readonly status: string }) {
  return (
    <footer className="statusbar">
      <span className="statusbar__hint hint-text">{hint}</span>
      <span className="statusbar__main status-main" data-testid="paint-status">
        {status}
      </span>
      <span className="statusbar__tag">{msOf(status)}</span>
    </footer>
  );
}
