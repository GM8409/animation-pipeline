// 骨架坞：骨架树 / 姿态（三态互斥里的骨架态）与编辑·骨架的结构坞。
//
// 从 `PaintChrome.tsx` 拆出来只为压 400 行硬线；这里仍然只吃 props，不读 store，
// 写盘回调全部由 `PaintShell` 从 `paintActions` / `useBoneEdit` 递进来。
import { parentChoicesOf } from '../../../runtime/bones.ts';
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import { DockActions } from '../../components/dock/DockActions.tsx';
import type { DockActionGroup } from '../../components/dock/DockActions.tsx';
import { DockSection } from '../../components/dock/DockSection.tsx';
import { BonePanel } from './BonePanel.tsx';
import { PartBinds } from './PartBinds.tsx';
import type { PartRow } from './PartBinds.tsx';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export function SkeletonTreeDock({
  tree,
  bone,
  selBones = [],
  ik = null,
  onSetIk,
  onClearIk,
  onPick,
}: {
  readonly tree: readonly BoneNode[];
  readonly bone: string | null;
  readonly selBones?: readonly string[];
  readonly ik?: readonly string[] | null;
  readonly onSetIk?: () => void;
  readonly onClearIk?: () => void;
  readonly onPick: (bone: string, additive?: boolean) => void;
}) {
  const selected = selBones.length > 0 ? selBones : (bone === null ? [] : [bone]);
  return (
    <DockFrame id="rigtree" title="骨架树">
      {tree.length === 0 ? <p className="note">这份素材还没有骨</p> : null}
      {/* draw 的列表形态是 `.list > .item`（part-lab.css 44–76）：`.item` 自带深底 + hover + `.on`。
          以前这里是 `<ul class="paint-list">` + 裸 `<button class="btn">`，两条都不存在 → 白底按钮。 */}
      <div className="list" data-testid="paint-bones">
        {tree.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className={selected.includes(item.id) ? 'item on' : 'item'}
            data-testid={`paint-bone-${item.id}`}
            data-on={selected.includes(item.id) ? '1' : undefined}
            style={{ paddingLeft: 8 + item.depth * 12 }}
            title={`${item.id}｜长 ${Math.round(item.len)}｜静息角 ${Math.round(item.ang)}°（Shift 加减选）`}
            onClick={(event) => onPick(item.id, event.shiftKey)}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') onPick(item.id, event.shiftKey); }}
          >
            <i className="dot" style={{ background: item.id === bone ? '#e0a94c' : '#5b7fae' }} />
            <span>{item.name === null ? item.id : `${item.name}（${item.id}）`}</span>
            <span className="tag">{Math.round(item.len)}</span>
          </div>
        ))}
      </div>
      <div className="row" data-testid="paint-tree-ik-name">
        <span>IK 链</span>
        <b>{ik === null || ik.length === 0 ? '—' : ik.join(' → ')}</b>
      </div>
      <div className="btns">
        <button type="button" data-testid="paint-tree-ik-set" disabled={bone === null || tree.length < 2} onClick={() => onSetIk?.()}>
          设为 IK 链
        </button>
        <button type="button" data-testid="paint-tree-ik-clear" disabled={ik === null || ik.length === 0} onClick={() => onClearIk?.()}>
          取消 IK
        </button>
      </div>
      <p className="note">点节点选中骨（Shift 加减选）；缩进表示父子关系。IK 链在骨架树里单骨设置，切到姿态即可拖链末端。</p>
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
  bone = null,
  path = null,
  parts = [],
  onBindPart,
  onUnbindBone,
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
  /** 当前骨 id（部件列表要按它判断"这根骨绑了谁"）。 */
  readonly bone?: string | null;
  readonly path?: string | null;
  /** 这份素材的部件与各自的骨；多骨时 `binds` 带完整关系。 */
  readonly parts?: readonly PartRow[];
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
  readonly onUnbindBone?: (path: string, part: string, bone: string) => void;
}) {
  const delta = node === null ? 0 : pose[node.id] ?? 0;
  const posed = Object.values(pose).some((value) => Math.abs(value) > 0.0001);
  const bound = bone === null ? [] : parts.filter((item) => item.bone === bone || item.binds?.includes(bone) === true);
  const actionGroups: DockActionGroup[] = [
    {
      id: 'pose',
      actions: [
        {
          id: 'reset',
          label: '复位姿态',
          testId: 'paint-pose-reset',
          enabled: posed,
          reason: posed ? undefined : '当前姿态还没有增量，无需复位',
          onClick: onReset,
        },
        {
          id: 'ik-set',
          label: '设为 IK 链',
          testId: 'paint-ik-set',
          enabled: node !== null && tree.length >= 2,
          reason: node === null ? '先在骨架树里选一根骨' : tree.length < 2 ? '骨架至少需要两节骨才能设 IK 链' : undefined,
          onClick: onSetIk,
        },
        {
          id: 'ik-clear',
          label: '取消 IK',
          testId: 'paint-ik-clear',
          enabled: ik !== null,
          reason: ik === null ? '当前骨架还没有 IK 链' : undefined,
          onClick: onClearIk,
        },
        {
          id: 'ik-toggle',
          label: `IK ${ikOn ? '开' : '关'}`,
          testId: 'paint-ik-toggle',
          enabled: ik !== null,
          reason: ik === null ? '先设置 IK 链再开关' : undefined,
          dataOn: ikOn,
          onClick: onToggleIk,
        },
      ],
    },
    {
      id: 'enter',
      actions: [{ id: 'enter-bone', label: '进入骨架编辑', testId: 'paint-enter-bone', onClick: onEnterBone }],
    },
  ];
  return (
    <DockFrame id="pose" title="姿态">
      <p className="note">
        {tree.length === 0 ? '空骨架：先进入骨架编辑，添加第一条根骨。' : node === null ? '在骨架树里选一根骨，再看它的姿态。' : `当前骨：${node.name ?? node.id}`}
      </p>
      {node === null ? null : (
        <div className="row" data-testid="paint-pose-delta">
          <span>姿态增量</span>
          <b>{Math.round(delta * 10) / 10}°</b>
        </div>
      )}
      {ik === null ? null : (
        <p className="note" data-testid="paint-ik-chain">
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
      <DockActions groups={actionGroups} testIdPrefix="paint-pose-actions" />
      {/* draw K7 的「已绑定」：姿态坞里直接看这根骨挂了哪些部件；横排胶囊整颗点击解绑。 */}
      <DockSection title="已绑定" count={bound.length} defaultOpen testId="paint-pose-binds">
        {bound.length === 0 ? (
          <p className="note">
            {bone === null ? '先在骨架树里选一根骨。' : '这根骨还没有绑定部件：进「骨架编辑」后按行绑。'}
          </p>
        ) : (
          <PartBinds parts={bound} bone={bone} path={path} onBindPart={onBindPart} onUnbindBone={onUnbindBone} />
        )}
      </DockSection>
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
  parts = [],
  onBindPart,
  onUnbindBone,
  weight,
  onBoneLive,
  onBoneLiveEnd,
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
  /** 这份素材的部件与各自的骨：给骨侧「绑定实例 / 逐行解绑」（draw J6 / J10）。 */
  readonly parts?: readonly PartRow[];
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
  readonly onUnbindBone?: (path: string, part: string, bone: string) => void;
  /** 骨架结构「权重」分区与归点坞共用的会话句柄（draw `#skWeightSect`）。 */
  readonly weight?: PaintWeightHandle;
  readonly onBoneLive?: (path: string, change: BoneEdit, session: string) => void;
  readonly onBoneLiveEnd?: () => void;
}) {
  return (
    <DockFrame id="rig" title="骨架结构">
      {tree.length === 0 ? (
        <div>
          <p className="note">空骨架：点「添加根骨」创建第一条独立骨；骨架可以没有主骨，也可以有多根根骨。</p>
          <div className="btns">
            <button type="button" data-testid="paint-add-root" onClick={() => (onAddRoot === undefined ? onBone(path, { k: 'root' }) : onAddRoot())}>
              添加根骨
            </button>
          </div>
        </div>
      ) : node === null ? (
        <p className="note">在骨架树里选一根骨再改结构。</p>
      ) : (
        <BonePanel
          bone={node.id}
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
          parts={parts}
          onBindPart={onBindPart}
          onUnbindBone={onUnbindBone}
          weight={weight}
          wtR={node.wtR ?? 0}
          onBoneLive={onBoneLive}
          onBoneLiveEnd={onBoneLiveEnd}
        />
      )}
    </DockFrame>
  );
}
