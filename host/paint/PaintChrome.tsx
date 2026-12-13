// B8e · 绘画台的壳零件：竖条 / 工具条 / 骨坞
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
import type { BoneEdit, BoneNode } from '../../runtime/bones.ts';
import type { ReactNode } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { DockFrame } from '../components/dock/DockFrame.tsx';
import { RigDock, SkeletonPoseDock, SkeletonTabs, SkeletonTreeDock } from './SkeletonDocks.tsx';
import { boneDiagOf } from '../../runtime/interpreters/fig-bind.ts';
import { DEFAULT_WEIGHT_MARKS } from './paint-weight-marks.ts';
import type { PaintWeightMarks } from './paint-weight-marks.ts';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { PaintCanvas } from './PaintCanvas.tsx';
import { PartBox } from './PartBox.tsx';
import type { PartStyle } from './PartBox.tsx';
import { EditPointDock } from './EditPointDock.tsx';
import { CreateDock } from './CreateDock.tsx';
import { ViewDock } from './ViewDock.tsx';
import type { PaintShow } from './ViewDock.tsx';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { CreateOptions, PaintCreateTool } from './paint-create.ts';
import type { PaintPolicy } from './paint-policy.ts';

export type PaintView = 'assets' | 'layers';

/**
 * 路径面板（打开 / 新建）。新建走 `initProject`：那边会顺手建一份素材并登记，
 * 但**只是省一步**——"新建工程"不等于"建素材"，已有工程里用竖条「＋ 新建素材」再加（B8j）。
 */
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

/** 左侧竖条：照 draw 只留 新建素材 / 选择素材 / 图层管理器 / 收起；工程动作归侧栏。 */
export function PaintRail({
  open,
  view,
  count,
  onView,
  onToggle,
  onNewProto,
}: {
  readonly open: boolean;
  readonly view: PaintView;
  readonly count: number;
  readonly onView: (next: PaintView) => void;
  readonly onToggle: () => void;
  /** 在这个工程里**再**建一份空白素材（一份素材一张骨，不是给现有素材加骨）。 */
  readonly onNewProto: () => void;
}) {
  return (
    <nav className="rail" aria-label="面板" data-testid="paint-rail">
      <button
        type="button"
        data-testid="paint-new-proto"
        title="新建素材：在这个工程里再建一份空白原型（0 骨 0 部件，再自己画）"
        onClick={onNewProto}
      >
        ＋ 新建素材
      </button>
      <button
        type="button"
        data-testid="paint-assets"
        data-on={open && view === 'assets' ? '1' : '0'}
        title="选择素材：这一部片用到的原型（一份素材一张骨）"
        onClick={() => onView('assets')}
      >
        选择素材 <span className="rail-count">{count}</span>
      </button>
      <button
        type="button"
        data-testid="paint-layers"
        data-on={open && view === 'layers' ? '1' : '0'}
        title="图层管理器：这份素材的部件与骨"
        onClick={() => onView('layers')}
      >
        图层管理器
      </button>
      <span className="rail-gap" />
      <button type="button" data-testid="paint-toggle" title={open ? '收起主侧栏' : '展开主侧栏'} onClick={onToggle}>
        {open ? '‹' : '›'}
      </button>
    </nav>
  );
}

export { PaintStage } from './PaintStage.tsx';


/** 工具条：draw 的模式组 + 选择 + 已选计数 + 适配；状态句移到底部状态行。 */
export function PaintToolbar({
  skeleton,
  edit,
  current,
  part,
  selected,
  editSub,
  onSub,
  onSkeleton,
  onEdit,
  editAction,
  onFit,
  bindPick = false,
  bindAction,
  onBind = () => undefined,
  dirty,
  onDone,
  onCancel,
  onUndo,
  undoBusy,
}: {
  readonly skeleton: boolean;
  readonly edit: boolean;
  readonly current: string | null;
  /** 选中的部件（绘画态的实例）：顶栏面包屑 `素材 · 部件`，照 draw 的「图层名 · 实例名」。 */
  readonly part: string | null;
  readonly selected: number;
  readonly editSub: PaintEditSub;
  readonly onSub: (next: PaintEditSub) => void;
  readonly onSkeleton: (next: boolean) => void;
  readonly onEdit: (next: boolean) => void;
  /** 进编辑的门槛（`paintPolicy.actions.enterEdit`）：没选实例 / 骨时按钮点不动，title 说原因。 */
  readonly editAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onFit: () => void;
  /** 对象态绑定拾取：点「绑定」再点骨。 */
  readonly bindPick?: boolean;
  readonly bindAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onBind?: () => void;
  /** 编辑草稿有没有改过：没改过时「完成 / 取消」置灰，同 draw。 */
  readonly dirty: boolean;
  readonly onDone: () => void;
  readonly onCancel: () => void;
  /** 撤销上一次写盘（文档层 `.bak`，一级；多级留给 git，architecture arch-1.7 D9）。 */
  readonly onUndo: () => void;
  readonly undoBusy: boolean;
}) {
  return (
    <div className="toolbar" data-testid="paint-toolbar">
      <button type="button" data-testid="paint-object" data-on={!skeleton && !edit ? '1' : '0'} onClick={() => onSkeleton(false)}>
        对象
      </button>
      <button
        type="button"
        data-testid="paint-edit"
        data-on={edit ? '1' : '0'}
        disabled={!edit && editAction !== undefined && !editAction.enabled}
        title={edit ? '退出编辑（回对象，Tab 也行）' : (editAction?.reason || '编辑：改这一块的点 / 线 / 面')}
        onClick={() => onEdit(!edit)}
      >
        {edit ? '编辑中' : '编辑'}
      </button>
      <button type="button" data-testid="paint-skeleton" data-on={skeleton ? '1' : '0'} onClick={() => onSkeleton(true)}>
        骨架
      </button>
      <span style={{ width: 1, height: 18, background: '#2c2c36', margin: '0 4px' }} />
      {edit ? (
        <>
          {(['point', 'edge', 'face'] as const).map((sub) => (
            <button
              key={sub}
              type="button"
              data-testid={`paint-sub-${sub}`}
              data-on={editSub === sub ? '1' : '0'}
              title={sub === 'point' ? '点选择（1）：只有这里能拖点' : sub === 'edge' ? '线选择（2）' : '面选择（3）'}
              onClick={() => onSub(sub)}
            >
              {sub === 'point' ? '点' : sub === 'edge' ? '线' : '面'}
          </button>
          ))}
          <button type="button" data-testid="paint-sub-bone" data-on={editSub === 'bone' ? '1' : '0'} title="骨架结构：增删骨 / 换父" onClick={() => onSub('bone')}>
            骨架
          </button>
          <span style={{ width: 1, height: 18, background: '#2c2c36', margin: '0 4px' }} />
          <button type="button" data-testid="paint-done" disabled={!dirty} title="提交这一轮编辑" onClick={onDone}>
            完成
          </button>
          <button type="button" data-testid="paint-cancel" disabled={!dirty} title="回滚这一轮编辑" onClick={onCancel}>
            取消
          </button>
        </>
      ) : null}
      {/* 「选择」不是工具态：对象态点部件、编辑态点 / 线 / 面都由面决定，这里只是标出当前操作语义。
          以前做成 `data-on="1"` 恒真 + 空 onClick 的按钮，点了没反应，像坏开关（audit C6）。 */}
      <span
        data-testid="paint-select"
        title="选择不是开关：对象态点部件、编辑态点 / 线 / 面，随当前模式自动生效"
        style={{ padding: '2px 6px', color: '#8a8a96', border: '1px solid transparent' }}
      >
        选择
      </span>
      {!skeleton && !edit ? (
        <button
          type="button"
          data-testid="paint-bind"
          data-on={bindPick ? '1' : '0'}
          disabled={bindAction?.enabled === false || (bindAction === undefined && part === null)}
          title={bindAction?.reason || (part === null ? '先选一个部件，再点绑定' : '绑定：把选中部件挂到画布上的骨')}
          onClick={onBind}
        >
          {bindPick ? '取消绑定' : '绑定'}
        </button>
      ) : null}
      <span className="muted" style={{ marginLeft: 8 }} data-testid="paint-breadcrumb">
        {current === null ? '没有素材' : part === null ? current : `${current} · ${part}`}
      </span>
      <span className="toolbar-gap" />
      <span className="muted" data-testid="paint-selected">
        已选 {selected} 项
      </span>
      <button type="button" data-testid="paint-undo" disabled={undoBusy} title="撤销上一次写盘（文档层 .bak，一级）" onClick={onUndo}>
        撤销
      </button>
      <button type="button" data-testid="paint-fit" title="适配素材（双击画布同一条）" onClick={onFit}>
        适配
      </button>
    </div>
  );
}

/** 底部状态行：左边一句提示、右边当前状态（draw 的 hint / stats 同位）。 */
export function PaintStatusBar({ hint, status }: { readonly hint: string; readonly status: string }) {
  return (
    <footer className="statusbar">
      <span className="hint-text">{hint}</span>
      <span className="status-main" data-testid="paint-status">
        {status}
      </span>
    </footer>
  );
}

/**
 * 右侧坞（B8f，F11 第 3 步）：按模式与选中物切，不是一个常驻大坞。
 *
 * draw 的同位块是 `aside.dock[data-dock]` 里按模式显示的 `rigtree` / `rig` / `pose` / `layer`。
 * 我们这一页只有素材，所以：
 *   · 对象态 → `shape`（这份素材的概览；形状属性还没做成可编的，先如实只读）
 *   · 编辑态 → `edit-point`（点数 / 选中序号；画布上拖点）
 *   · 骨架态 → `rigtree`（骨架树）/ `pose`（姿态），tab 切；不写结构、不写绑定
 *   · 编辑·骨架 → `rig`（骨架结构；添加根骨只在空骨架这里）
 * 时间轴、属性（实例）这些是剪辑页的坞，**不在这页出现**。
 */
export function PaintDocks({
  found, node, tree, bone, part, skeleton, policy,
  layer = null,
  edit = false, editSub = 'point', addMode = null, point = null, point2 = null, edges = [], face = null,
  skeletonTab = 'pose', onSkeletonTab = () => undefined, onEnterBone = () => undefined,
  pose = {}, onResetPose = () => undefined,
  weightDock = null,
  selectionDock = null,
  weightMarks = DEFAULT_WEIGHT_MARKS,  ik = null, ikOn = true, onSetIk = () => undefined, onClearIk = () => undefined, onToggleIk = () => undefined,
  createTool = null, createOpts,
  show = { grid: true, axes: true, others: true, solid: false }, onShow = () => undefined,
  onTool = () => undefined, onCreateOpt,
  hasPending = false, bonePending = false, pendingName = null, onFinishCreate = () => undefined, onCancelCreate = () => undefined,
  onAddMode, onConnect, onPick, onBone, onPickPart,
  onBox, onRadius, onStyle, onAddRoot,
  onRename = () => undefined, onDeletePart = () => undefined, onHoleCut,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly node: BoneNode | null;
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  /** 当前会话层；创建几何时落这一层。 */
  readonly layer?: string | null;
  /** 对象态选中的部件（`null` = 没选）。 */
  readonly part: string | null;
  readonly skeleton: boolean;
  readonly policy: PaintPolicy;
  readonly edit?: boolean;
  readonly editSub?: PaintEditSub;
  readonly skeletonTab?: 'tree' | 'pose';
  readonly onSkeletonTab?: (next: 'tree' | 'pose') => void;
  readonly onEnterBone?: () => void;
  readonly pose?: Readonly<Record<string, number>>;
  readonly onResetPose?: () => void;
  /** 编辑 · 骨架的归点坞；由 `PaintShell` 组装，避免这里再长一段 props。 */
  readonly weightDock?: ReactNode;
  /** 多选时的「选中」坞；非空时不再显示单块「实例属性」。 */
  readonly selectionDock?: ReactNode;
  /** 骨架姿态的缓冲 / 前置轮廓开关；与归点坞共用同一份会话状态。 */
  readonly weightMarks?: PaintWeightMarks;
  readonly ik?: readonly string[] | null;
  readonly ikOn?: boolean;
  readonly onSetIk?: () => void;
  readonly onClearIk?: () => void;
  readonly onToggleIk?: () => void;
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  readonly point2?: number | null;
  readonly edges?: readonly (readonly [number, number])[];
  readonly face?: number | null;
  readonly createTool?: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly show?: PaintShow;
  readonly onShow?: (next: PaintShow) => void;
  readonly onTool?: (tool: PaintCreateTool | null) => void;
  readonly onCreateOpt?: (next: CreateOptions) => void;
  readonly hasPending?: boolean;
  readonly bonePending?: boolean;
  readonly pendingName?: string | null;
  readonly onFinishCreate?: () => void;
  readonly onCancelCreate?: () => void;
  readonly onAddMode?: (next: PaintAddMode | null) => void;
  readonly onConnect?: (a: number, b: number) => void;
  readonly onHoleCut?: () => void;
  /** 在骨架树里点一根骨（与画布上点骨同一条：只改选中，不写盘）。 */
  readonly onPick: (bone: string) => void;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onBindPart: (part: string, bone: string | null) => void;
  readonly onPickPart: (part: string | null) => void;
  readonly onBox: (part: string, box: Box) => void;
  readonly onRadius: (part: string, radius: number) => void;
  readonly onStyle: (part: string, style: PartStyle) => void;
  readonly onAddRoot?: () => void;
  readonly onRename?: (part: string, name: string | null) => void;
  readonly onDeletePart?: (part: string) => void;
}) {
  if (found === null) {
    return (
      <aside className="docks" data-testid="paint-dock" data-mode="none">
        <p className="empty" style={{ padding: 12 }}>
          先选一份素材（这个工程还没有素材时，竖条「＋ 新建素材」建一份）。
        </p>
      </aside>
    );
  }
  const actions = policy.actions;
  // 骨诊断：选中一根骨时算"挂了几块零件、共多少点"（draw 的 `#boneDiag`，只读）。
  const boneDiag = node === null || found.proto.engine !== 'fig' ? null : boneDiagOf(found.proto, node.id).text;
  return (
    <aside className="docks" data-testid="paint-dock" data-mode={skeleton ? 'skeleton' : edit ? 'edit' : 'object'}>
      {edit && editSub !== 'bone' ? (
        <EditPointDock found={found} part={part} point={point} point2={point2} editSub={editSub} edges={edges} face={face} addMode={addMode} onAddMode={onAddMode ?? (() => undefined)} onConnect={onConnect} onHoleCut={onHoleCut} />
      ) : null}
      {selectionDock}
      {skeleton || edit || hasPending || selectionDock !== null ? null : (
        <DockFrame id="shape" title="实例属性">
          <ul className="paint-list" data-testid="paint-part-list">
            {found.proto.engine === 'fig'
              ? found.proto.parts.map((item) => (
                  <li key={item.id}>
                    <button type="button" data-testid={`dock-part-${item.id}`} data-on={item.id === part ? '1' : '0'} onClick={() => onPickPart(item.id)}>
                      {item.name ?? item.id}
                      <span className="badge">{item.paint.type}</span>
                    </button>
                  </li>
                ))
              : null}
          </ul>
          {found.proto.engine === 'fig' && found.proto.parts.length === 0 ? (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              空白素材：没有部件可改。加骨在骨架姿态「进入骨架编辑」；加部件属绘画工具组，未做。
            </p>
          ) : part === null ? (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              点画布上的一块部件（或上面一行）：改它的盒（点集会跟着缩放）。
            </p>
          ) : (
            <PartBox found={found} part={part} onBox={onBox} onRadius={onRadius} onStyle={onStyle} onRename={onRename} onDelete={onDeletePart} deleteAction={actions.deleteSelection} />
          )}
        </DockFrame>
      )}
      {skeleton ? <SkeletonTabs tab={skeletonTab} onTab={onSkeletonTab} /> : null}
      {skeleton && skeletonTab === 'tree' ? (
        <SkeletonTreeDock tree={tree} bone={bone} onPick={onPick} />
      ) : null}
      {edit && editSub === 'bone' ? <SkeletonTreeDock tree={tree} bone={bone} onPick={onPick} /> : null}
      {skeleton && skeletonTab === 'pose' ? <SkeletonPoseDock tree={tree} node={node} pose={pose} ik={ik} ikOn={ikOn} showBuffer={weightMarks.showBuffer} showPreOutline={weightMarks.showPreOutline} onShowBuffer={weightMarks.onShowBuffer} onShowPreOutline={weightMarks.onShowPreOutline} onReset={onResetPose} onSetIk={onSetIk} onClearIk={onClearIk} onToggleIk={onToggleIk} onEnterBone={onEnterBone} /> : null}
      {edit && editSub === 'bone' ? (
        <RigDock
          path={found.path}
          tree={tree}
          node={node}
          onBone={onBone}
          onAddRoot={onAddRoot}
          addChildAction={actions.addChild}
          deleteBoneAction={actions.deleteBone}
          diag={boneDiag}
        />
      ) : null}
      {edit && editSub === 'bone' ? weightDock : null}
      {skeleton || edit ? null : (
        <CreateDock
          createTool={createTool}
          createOpts={createOpts}
          onTool={onTool}
          onOpt={onCreateOpt}
          hasPending={hasPending}
          bonePending={bonePending}
          pendingName={pendingName}
          onFinish={onFinishCreate}
          onCancel={onCancelCreate}
          shapeAction={actions.createShape}
          boneAction={actions.createBoneChain}
        />
      )}
      {edit ? null : <ViewDock show={show} onShow={onShow} />}
    </aside>
  );
}
