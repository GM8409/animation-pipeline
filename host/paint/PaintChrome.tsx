// B8e · 绘画台的壳零件：竖条 / 工具条 / 骨坞
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
import { partBindsOf, parentChoicesOf } from '../../runtime/bones.ts';
import type { BoneEdit, BoneNode } from '../../runtime/bones.ts';
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { BonePanel } from '../app/docks/BonePanel.tsx';
import { PartBinds } from '../app/docks/PartBinds.tsx';
import { DockFrame } from '../components/dock/DockFrame.tsx';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { PaintCanvas } from './PaintCanvas.tsx';
import { PartBox } from './PartBox.tsx';
import { EditPointDock } from './EditPointDock.tsx';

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

/** 左侧竖条：新建 / 素材 / 图层 / 剪辑→ / 打开… / 收起（draw 的 `aside.rail` 不带模式键）。 */
export function PaintRail({
  open,
  view,
  count,
  onView,
  onToggle,
  onNew,
  onNewProto,
  onOpen,
}: {
  readonly open: boolean;
  readonly view: PaintView;
  readonly count: number;
  readonly onView: (next: PaintView) => void;
  readonly onToggle: () => void;
  /** 新建工程 = 建一份素材（draw 的 `railNew`）。 */
  readonly onNew: () => void;
  /** 在这个工程里**再**建一份空白素材（一份素材一张骨，不是给现有素材加骨）。 */
  readonly onNewProto: () => void;
  readonly onOpen: () => void;
}) {
  return (
    <nav className="rail" aria-label="面板" data-testid="paint-rail">
      <div className="rail-title">素材</div>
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
        data-testid="paint-new-proto"
        title="新建素材：在这个工程里再建一份空白原型（0 骨 0 部件，再自己画）"
        onClick={onNewProto}
      >
        ＋ 新建素材
      </button>
      <button
        type="button"
        data-testid="paint-layers"
        data-on={open && view === 'layers' ? '1' : '0'}
        title="图层管理器：这份素材的部件与骨"
        onClick={() => onView('layers')}
      >
        图层（部件与骨）
      </button>
      <a className="rail-link" data-testid="paint-to-edit" href={cutUrl()} title="去剪辑：把本工程的素材排成片子">
        剪辑 →
      </a>
      <button type="button" data-testid="paint-new" title="新建工程：顺手建好第一份素材（一个工程一套骨）" onClick={onNew}>
        新建…
      </button>
      <button type="button" data-testid="paint-open" title="打开另一个工程（目录选择）" onClick={onOpen}>
        打开…
      </button>
      <span className="rail-gap" />
      <button type="button" data-testid="paint-toggle" title={open ? '收起主侧栏' : '展开主侧栏'} onClick={onToggle}>
        {open ? '⟨ 收起' : '⟩ 展开'}
      </button>
    </nav>
  );
}

/**
 * 画布区：只有一份素材的静息态。
 *
 * 三句话都拦在这一层：code 素材不画（没有部件与骨）；没有 fig 素材不放空画布的白；
 * fig 素材才建 `PaintCanvas`（它的 `key` 是 kind——换素材 = 重建，不沿用上一份的视图）。
 */
export function PaintStage({
  found,
  width,
  height,
  bone,
  part,
  skeleton,
  edit = false,
  point = null,
  rectTool,
  onPick,
  onPickPart,
  onAng,
  onBox,
  onAddPart,
  onPickPoint,
  onPoints,
  onInsertPoint,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly width: number;
  readonly height: number;
  readonly bone: string | null;
  readonly part: string | null;
  readonly skeleton: boolean;
  readonly edit?: boolean;
  readonly point?: number | null;
  readonly rectTool: boolean;
  readonly onPick: (bone: string) => void;
  readonly onPickPart: (part: string | null) => void;
  readonly onBox: (part: string, box: Box) => void;
  readonly onAng: (bone: string, ang: number) => void;
  readonly onAddPart: (box: Box, bone: string | null) => void;
  readonly onPickPoint?: (point: number | null) => void;
  readonly onPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
}) {
  if (found === null) {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="empty">
          这个工程还没有 fig 素材：竖条「＋ 新建素材」建一份（空白），再在对象态往里加部件。
        </p>
      </main>
    );
  }
  if (found.proto.engine !== 'fig') {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="empty">「{found.proto.kind}」是 code 素材：没有部件与骨，素材页不画它（剪辑页照常能用）。</p>
      </main>
    );
  }
  const blank = found.proto.parts.length === 0;
  return (
    <main className="stage" data-testid="paint-stage" data-blank={blank ? '1' : undefined} style={blank ? { position: 'relative' } : undefined}>
      {blank ? (
        <p className="empty" style={{ position: 'absolute', left: 12, top: 12, pointerEvents: 'none' }}>
          「{found.proto.kind}」是空白素材：对象态点工具条「矩形」，在画布上拖一个框；骨架态可以加根骨。
        </p>
      ) : null}
      <PaintCanvas
        key={found.proto.kind}
        proto={found.proto}
        width={width}
        height={height}
        bone={bone}
        part={part}
        showBones={skeleton}
        edit={edit}
        point={point}
        rectTool={rectTool}
        onPick={onPick}
        onAng={onAng}
        onPickPart={onPickPart}
        onBox={onBox}
        onAddPart={onAddPart}
        onPickPoint={onPickPoint}
        onPoints={onPoints}
        onInsertPoint={onInsertPoint}
      />
    </main>
  );
}

/** 工具条：对象 / 编辑（点）/ 骨架（draw 的模式条在画布顶上）+ 当前素材 + 一句状态。 */
export function PaintToolbar({
  skeleton,
  edit,
  rectTool,
  current,
  status,
  onSkeleton,
  onEdit,
  onRect,
}: {
  readonly skeleton: boolean;
  readonly edit: boolean;
  readonly rectTool: boolean;
  readonly current: string | null;
  readonly status: string;
  readonly onSkeleton: (next: boolean) => void;
  readonly onEdit: (next: boolean) => void;
  readonly onRect: (next: boolean) => void;
}) {
  return (
    <div className="toolbar" data-testid="paint-toolbar">
      <button type="button" data-testid="paint-object" data-on={!skeleton && !edit ? '1' : '0'} onClick={() => onSkeleton(false)}>
        对象
      </button>
      <button type="button" data-testid="paint-edit" data-on={edit ? '1' : '0'} onClick={() => onEdit(!edit)}>
        编辑（点）
      </button>
      <button type="button" data-testid="paint-skeleton" data-on={skeleton ? '1' : '0'} onClick={() => onSkeleton(true)}>
        骨架
      </button>
      <button
        type="button"
        data-testid="paint-rect"
        data-on={rectTool ? '1' : '0'}
        disabled={skeleton || edit}
        title="矩形工具：在画布上拖一个框，抬手落一块四角一面的几何"
        onClick={() => onRect(!rectTool)}
      >
        矩形
      </button>
      <span className="muted" style={{ marginLeft: 8 }}>
        {current === null ? '没有素材' : `素材 ${current}`}
      </span>
      <span className="toolbar-gap" />
      <span className="muted" data-testid="paint-status">
        {status}
      </span>
    </div>
  );
}

/**
 * 右侧坞（B8f，F11 第 3 步）：按模式与选中物切，不是一个常驻大坞。
 *
 * draw 的同位块是 `aside.dock[data-dock]` 里按模式显示的 `rigtree` / `rig` / `pose` / `layer`。
 * 我们这一页只有素材，所以：
 *   · 对象态 → `shape`（这份素材的概览；形状属性还没做成可编的，先如实只读）
 *   · 编辑态 → `edit-point`（点数 / 选中序号；画布上拖点）
 *   · 骨架态 → `rigtree`（骨架树）/ `rig`（骨结构）/ `bind`（部件绑定）三块拆开
 * 时间轴、属性（实例）这些是剪辑页的坞，**不在这页出现**。
 */
export function PaintDocks({
  found,
  node,
  tree,
  bone,
  part,
  skeleton,
  edit = false,
  point = null,
  onPick,
  onBone,
  onDeleteBone,
  onBindPart,
  onPickPart,
  onBox,
  onRadius,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly node: BoneNode | null;
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  /** 对象态选中的部件（`null` = 没选）。 */
  readonly part: string | null;
  readonly skeleton: boolean;
  readonly edit?: boolean;
  readonly point?: number | null;
  /** 在骨架树里点一根骨（与画布上点骨同一条：只改选中，不写盘）。 */
  readonly onPick: (bone: string) => void;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone: (bone: string) => void;
  readonly onBindPart: (part: string, bone: string | null) => void;
  readonly onPickPart: (part: string | null) => void;
  readonly onBox: (part: string, box: Box) => void;
  readonly onRadius: (part: string, radius: number) => void;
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
  const parts = partBindsOf(found.proto);
  return (
    <aside className="docks" data-testid="paint-dock" data-mode={skeleton ? 'skeleton' : edit ? 'edit' : 'object'}>
      {edit ? <EditPointDock found={found} part={part} point={point} /> : null}
      {skeleton || edit ? null : (
        <DockFrame id="shape" title="部件">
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
              空白素材：没有部件可改。加骨在骨架态；加部件属绘画工具组，未做。
            </p>
          ) : part === null ? (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              点画布上的一块部件（或上面一行）：改它的盒（点集会跟着缩放）。
            </p>
          ) : (
            <PartBox found={found} part={part} onBox={onBox} onRadius={onRadius} />
          )}
        </DockFrame>
      )}
      {skeleton ? (
        <DockFrame id="rigtree" title="骨架树">
          {tree.length === 0 ? <p className="muted">这份素材还没有骨</p> : null}
          <ul className="paint-list" data-testid="paint-bones">
            {tree.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={`paint-bone-${item.id}`}
                  data-on={item.id === bone ? '1' : '0'}
                  style={{ paddingLeft: 6 + item.depth * 12 }}
                  title={`${item.id}｜长 ${Math.round(item.len)}｜静息角 ${Math.round(item.ang)}°`}
                  onClick={() => onPick(item.id)}
                >
                  {item.name === null ? item.id : `${item.name}（${item.id}）`}
                  <span className="badge">{Math.round(item.len)}</span>
                </button>
              </li>
            ))}
          </ul>
        </DockFrame>
      ) : null}
      {skeleton ? (
        // `emptyHint` 与 `children` 在 `DockFrame` 里是互斥的（给了 emptyHint 就不挂子组件），
        // 所以"没选骨"才给 hint，选了骨就老实挂面板。
        <DockFrame id="rig" title="骨架结构" {...(node === null ? { emptyHint: '点一根骨（画布上或骨架树里）' } : {})}>
          {node === null ? undefined : (
            <BonePanel
              clip={null}
              bone={node.id}
              onEdit={() => undefined}
              path={found.path}
              len={node.len}
              restAng={node.ang}
              name={node.name}
              parent={parentChoicesOf(tree, node.id)}
              onBone={onBone}
              onDeleteBone={(path, id) => onDeleteBone(id)}
            />
          )}
        </DockFrame>
      ) : null}
      {skeleton ? (
        <DockFrame id="bind" title="部件绑定">
          <PartBinds parts={parts} bone={node === null ? null : node.id} path={found.path} onBindPart={(_path, part, next) => onBindPart(part, next)} />
        </DockFrame>
      ) : null}
    </aside>
  );
}

/** 去剪辑页：只带 `root` 与 `writer`（工程是同一份，页面是另一个入口）。 */
function cutUrl(): string {
  const params = new URLSearchParams(location.search);
  const query = new URLSearchParams();
  const root = params.get('root');
  const writer = params.get('writer');
  if (root !== null) query.set('root', root);
  if (writer !== null) query.set('writer', writer);
  return `/host/app/index.html?${query.toString()}`;
}
