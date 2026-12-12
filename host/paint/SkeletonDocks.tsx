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
  onEnterBone,
}: {
  readonly tree: readonly BoneNode[];
  readonly node: BoneNode | null;
  readonly onEnterBone: () => void;
}) {
  return (
    <DockFrame id="pose" title="姿态">
      <p className="muted" style={{ marginTop: 0 }}>
        {tree.length === 0 ? '空骨架：先进入骨架编辑，添加第一条根骨。' : node === null ? '在骨架树里选一根骨，再看它的姿态。' : `当前骨：${node.name ?? node.id}`}
      </p>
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
  onDeleteBone,
  onAddRoot,
}: {
  readonly path: string;
  readonly tree: readonly BoneNode[];
  readonly node: BoneNode | null;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone: (bone: string) => void;
  readonly onAddRoot?: () => void;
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
          onDeleteBone={(p, id) => onDeleteBone(id)}
        />
      )}
    </DockFrame>
  );
}
