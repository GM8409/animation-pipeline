// B8e · 绘画台的壳零件：竖条 / 工具条 / 骨坞
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。三段都只吃 props，不读 store。
import { partBindsOf, parentChoicesOf } from '../../runtime/bones.ts';
import type { BoneEdit, BoneNode } from '../../runtime/bones.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { BonePanel } from '../app/docks/BonePanel.tsx';
import { clearRoot } from '../app/openProject.ts';
import { sceneStore } from '../app/state.ts';
import { PaintCanvas } from './PaintCanvas.tsx';

export type PaintView = 'assets' | 'layers';

/** 左侧竖条：素材 / 图层 / 剪辑→ / 打开… / 收起（draw 的 `aside.rail` 不带模式键）。 */
export function PaintRail({
  open,
  view,
  count,
  onView,
  onToggle,
}: {
  readonly open: boolean;
  readonly view: PaintView;
  readonly count: number;
  readonly onView: (next: PaintView) => void;
  readonly onToggle: () => void;
}) {
  return (
    <nav className="rail" aria-label="面板" data-testid="paint-rail">
      <div className="rail-title">绘画台 · 画素材</div>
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
        图层（部件与骨）
      </button>
      <a className="rail-link" data-testid="paint-to-edit" href={cutUrl()} title="去剪辑：从本工程拿素材，排实例与时间轴">
        剪辑 →
      </a>
      <button
        type="button"
        data-testid="paint-open"
        title="打开另一个工程（回到目录选择）"
        onClick={() => {
          clearRoot();
          sceneStore.set((prev) => ({ ...prev, root: null }));
        }}
      >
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
  skeleton,
  onPick,
  onAng,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly width: number;
  readonly height: number;
  readonly bone: string | null;
  readonly skeleton: boolean;
  readonly onPick: (bone: string) => void;
  readonly onAng: (bone: string, ang: number) => void;
}) {
  if (found === null) {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="empty">这个工程没有 fig 素材：先在另一边建一份原型。</p>
      </main>
    );
  }
  if (found.proto.engine !== 'fig') {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="empty">「{found.proto.kind}」是 code 素材：没有部件与骨，绘画台不画它（剪辑页照常能用）。</p>
      </main>
    );
  }
  return (
    <main className="stage" data-testid="paint-stage">
      <PaintCanvas
        key={found.proto.kind}
        proto={found.proto}
        width={width}
        height={height}
        bone={bone}
        showBones={skeleton}
        onPick={onPick}
        onAng={onAng}
      />
    </main>
  );
}

/** 工具条：对象 / 骨架（draw 的模式条在画布顶上）+ 当前素材 + 一句状态。 */export function PaintToolbar({
  skeleton,
  current,
  status,
  onSkeleton,
}: {
  readonly skeleton: boolean;
  readonly current: string | null;
  readonly status: string;
  readonly onSkeleton: (next: boolean) => void;
}) {
  return (
    <div className="toolbar" data-testid="paint-toolbar">
      <button type="button" data-testid="paint-object" data-on={skeleton ? '0' : '1'} onClick={() => onSkeleton(false)}>
        对象
      </button>
      <button type="button" data-testid="paint-skeleton" data-on={skeleton ? '1' : '0'} onClick={() => onSkeleton(true)}>
        骨架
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
 * 骨坞：选中一根骨之后的五组控件（长 / 静息角 / 骨名 / 父骨 / 部件绑定）。
 *
 * `clip={null}` 是这一页与剪辑页的分水岭：素材里没有姿态，只有静息角——
 * 这里多出来的每个 `pose:` 都是替剪辑做主。
 */
export function PaintDock({
  found,
  node,
  tree,
  onBone,
  onDeleteBone,
  onBindPart,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly node: BoneNode | null;
  readonly tree: readonly BoneNode[];
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone: (bone: string) => void;
  readonly onBindPart: (part: string, bone: string | null) => void;
}) {
  if (found === null || node === null) {
    return (
      <div className="docks" data-testid="paint-dock">
        <p className="empty" style={{ padding: 12 }}>
          切到"骨架"、点一根骨：骨长 / 静息角 / 骨名 / 换父骨 / 部件绑定都在这里。
        </p>
      </div>
    );
  }
  return (
    <div className="docks" data-testid="paint-dock">
      <div style={{ padding: 12 }}>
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
          onDeleteBone={(path, bone) => onDeleteBone(bone)}
          parts={partBindsOf(found.proto)}
          onBindPart={(path, part, bone) => onBindPart(part, bone)}
        />
      </div>
    </div>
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
