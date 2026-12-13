// 骨架坞：骨架树 / 姿态（三态互斥里的骨架态）与编辑·骨架的结构坞。
//
// 从 `PaintChrome.tsx` 拆出来只为压 400 行硬线；这里仍然只吃 props，不读 store，
// 写盘回调全部由 `PaintShell` 从 `paintActions` / `useBoneEdit` 递进来。
import { parentChoicesOf } from '../../runtime/bones.ts';
import type { BoneEdit, BoneNode } from '../../runtime/bones.ts';
import { BonePanel } from '../app/docks/BonePanel.tsx';
import { DockFrame } from '../components/dock/DockFrame.tsx';

export function SkeletonTabs({
  tab,
  onTab,
}: {
  readonly tab: 'tree' | 'pose';
  readonly onTab: (next: 'tree' | 'pose') => void;
}) {
  return (
    <div className="dock-tabs" data-testid="paint-skeleton-tabs">
      <button type="button" data-testid="paint-skeleton-tab-tree" data-on={tab === 'tree' ? '1' : '0'} onClick={() => onTab('tree')}>
        骨架树
      </button>
      <button type="button" data-testid="paint-skeleton-tab-pose" data-on={tab === 'pose' ? '1' : '0'} onClick={() => onTab('pose')}>
        姿态
      </button>
    </div>
  );
}

export function SkeletonTreeDock({
  tree,
  bone,
  onPick,
}: {
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  readonly onPick: (bone: string) => void;
}) {
  return (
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
  );
}

export function SkeletonPoseDock({
  tree,
  node,
  pose,
  ik,
  ikOn,
  showBuffer,
  showPreOutline,
  onShowBuffer,
  onShowPreOutline,
  onReset,
  onSetIk,
  onClearIk,
  onToggleIk,
  onEnterBone,
}: {
  readonly tree: readonly BoneNode[];
  readonly node: BoneNode | null;
  readonly pose: Readonly<Record<string, number>>;
  readonly ik: readonly string[] | null;
  readonly ikOn: boolean;
  readonly showBuffer: boolean;
  readonly showPreOutline: boolean;
  readonly onShowBuffer: (next: boolean) => void;
  readonly onShowPreOutline: (next: boolean) => void;
  readonly onReset: () => void;
  readonly onSetIk: () => void;
  readonly onClearIk: () => void;
  readonly onToggleIk: () => void;
  readonly onEnterBone: () => void;
}) {
  const delta = node === null ? 0 : pose[node.id] ?? 0;
  const posed = Object.values(pose).some((value) => Math.abs(value) > 0.0001);
  return (
    <DockFrame id="pose" title="姿态">
      <p className="muted" style={{ marginTop: 0 }}>
        {tree.length === 0 ? '空骨架：先进入骨架编辑，添加第一条根骨。' : node === null ? '在骨架树里选一根骨，再看它的姿态。' : `当前骨：${node.name ?? node.id}`}
      </p>
      {node === null ? null : (
        <div className="row" data-testid="paint-pose-delta">
          <span>姿态增量</span>
          <b>{Math.round(delta * 10) / 10}°</b>
        </div>
      )}
      <div className="btns">
        <button type="button" data-testid="paint-pose-reset" disabled={!posed} onClick={onReset}>
          复位姿态
        </button>
        <button type="button" data-testid="paint-ik-set" disabled={node === null || tree.length < 2} onClick={onSetIk}>
          设为 IK 链
        </button>
        <button type="button" data-testid="paint-ik-clear" disabled={ik === null} onClick={onClearIk}>
          取消 IK
        </button>
        <button type="button" data-testid="paint-ik-toggle" data-on={ikOn ? '1' : '0'} disabled={ik === null} onClick={onToggleIk}>
          IK {ikOn ? '开' : '关'}
        </button>
      </div>
      {ik === null ? null : (
        <p className="muted" data-testid="paint-ik-chain">
          链：{ik.join(' → ')}
        </p>
      )}
      <label className="row">
        <span>显示缓冲区</span>
        <input type="checkbox" data-testid="paint-pose-buffer" checked={showBuffer} onChange={(event) => onShowBuffer(event.target.checked)} />
      </label>
      <label className="row">
        <span>前置轮廓</span>
        <input type="checkbox" data-testid="paint-pose-preoutline" checked={showPreOutline} onChange={(event) => onShowPreOutline(event.target.checked)} />
      </label>
      <button type="button" data-testid="paint-enter-bone" onClick={onEnterBone}>
        进入骨架编辑
      </button>
    </DockFrame>
  );
}

export function RigDock({
  path,
  tree,
  node,
  onBone,
  onAddRoot,
  addChildAction,
  deleteBoneAction,
  diag = null,
}: {
  readonly path: string;
  readonly tree: readonly BoneNode[];
  readonly node: BoneNode | null;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onAddRoot?: () => void;
  readonly addChildAction?: { readonly enabled: boolean; readonly reason: string };
  readonly deleteBoneAction?: { readonly enabled: boolean; readonly reason: string };
  /** 只读诊断一行：`骨 · n 零件 · m 点`（draw 的 `#boneDiag`）。 */
  readonly diag?: string | null;
}) {
  return (
    <DockFrame id="rig" title="骨架结构">
      {tree.length === 0 ? (
        <div>
          <p className="muted">空骨架：点「添加根骨」创建第一条独立骨；骨架可以没有主骨，也可以有多根根骨。</p>
          <button type="button" data-testid="paint-add-root" onClick={() => (onAddRoot === undefined ? onBone(path, { k: 'root' }) : onAddRoot())}>
            添加根骨
          </button>
        </div>
      ) : node === null ? (
        <p className="muted">在骨架树里选一根骨再改结构。</p>
      ) : (
        <BonePanel
          clip={null}
          bone={node.id}
          onEdit={() => undefined}
          path={path}
          len={node.len}
          restAng={node.ang}
          name={node.name}
          parent={parentChoicesOf(tree, node.id)}
          onBone={onBone}
          onDeleteBone={(p, id) => onBone(p, { k: 'delete', bone: id })}
          addChildAction={addChildAction}
          deleteBoneAction={deleteBoneAction}
          diag={diag}
        />
      )}
    </DockFrame>
  );
}
