// F11-1 · "落结果"那一半：就绪后的整棵树（竖条 / 工具条 / 画布 / 侧栏 / 坞）
//
// `AppShell` 只做四态分派与键盘；取数在 `hooks/useShell.ts`，组合在这里。
// 拆法按 `check-size` 的修法："取数"与"落结果"两段，中间用显式变量（`shell`）交接。
import { clipAt, frameAt } from '../../runtime/render.ts';
import { sceneStore } from './state.ts';
import { dispatchSession } from './commands.ts';
import type { Selection } from './session.ts';
import type { useStage } from './hooks/useStage.ts';
import type { useEditClip } from './hooks/useEditClip.ts';
import type { useBoneEdit } from './hooks/useBoneEdit.ts';
import type { Shell } from './hooks/useShell.ts';
import { CanvasArea } from './CanvasArea.tsx';
import { DockFrame } from '../components/dock/DockFrame.tsx';
import { Inspector } from './docks/Inspector.tsx';
import { SidePanel } from './SidePanel.tsx';
import { Rail } from './Rail.tsx';
import { ToolBar } from './ToolBar.tsx';
import { clearRoot } from './openProject.ts';
import { findProto } from './lookup.ts';
import { boneTreeOf, parentChoicesOf, partBindsOf } from '../../runtime/bones.ts';
import { TimelineDock } from './docks/TimelineDock.tsx';

export function Editor({ shell }: { readonly shell: Shell }) {
  const {
    state,
    t,
    playing,
    selectedId,
    mode,
    selection,
    bid,
    stage,
    edits,
    bones,
    boneDrop,
    undo,
    instances,
    view,
    setView,
    sideOpen,
    setSideOpen,
    total,
  } = shell;
  return (
    <div
      className="shell"
      data-testid="shell"
      data-state="ready"
      data-clips={state.scene?.clips.length ?? 0}
      data-playing={playing ? '1' : '0'}
      data-selected={selectedId ?? ''}
      data-mode={mode}
      data-sel-shapes={selection.shapes.length}
      data-sel-bones={selection.bones.length}
      data-side={sideOpen ? view : 'closed'}
      style={{ gridTemplateColumns: `152px minmax(0, 1fr)${sideOpen ? ' 260px' : ''}` }}
    >
      <Rail
        view={view}
        onView={(next) => {
          setView(next);
          setSideOpen(true);
        }}
        onOpen={() => {
          clearRoot();
          sceneStore.set((prev) => ({ ...prev, root: null }));
        }}
        onToggle={() => setSideOpen((prev) => !prev)}
        open={sideOpen}
        count={state.scene?.prototypes.length ?? 0}
      />
      <ToolBar
        mode={mode}
        playing={playing}
        t={t}
        total={total}
        onUndo={() => void undo.undo()}
        status={undo.status}
      />
      <main className="stage">
        {stage === null ? <p className="empty">建素材…</p> : <CanvasArea stage={stage} boneEdit={bones.edit} />}
      </main>
      {sideOpen ? (
        <SidePanel
          state={state}
          stage={stage}
          t={t}
          view={view}
          selectedId={selectedId}
          selectedIds={selection.shapes}
          mode={mode}
          bones={selection.bones}
          onCreate={instances.create}
          onAddRoot={(kind) => void bones.edit(kind, { k: 'root' })}
          status={instances.status}
        />
      ) : null}
      <Docks
        stage={stage}
        t={t}
        scene={state.scene}
        selectedId={selectedId}
        selection={selection}
        bid={bid}
        onSelectBid={(next) => dispatchSession({ k: 'select.bid', bid: next })}
        edit={edits.edit}
        clearPose={(clipId) => void edits.clearPose(clipId)}
        status={undo.status ?? edits.status}
        boneStatus={bones.status ?? boneDrop.status}
        onBone={bones.edit}
        onDeleteBone={(kind, bone) => {
          if (stage === null) return;
          void boneDrop.remove(kind, bone);
        }}
        onDelete={instances.remove}
        onGroup={instances.group}
        onBindPart={(kind, part, bone) => {
          void bones.edit(kind, { k: 'bone', part, bone });
        }}
      />
    </div>
  );
}

/**
 * 底部坞区（arch-4 G1 的第四层）。
 *
 * 现在只有两个坞，所以壳里直接列出来、由 `DockFrame` 统一标题与折叠；
 * **等第三个坞出现再上登记表**（`defineDock` 已经就位），现在写注册器只是多一层间接。
 */
function Docks({
  stage,
  t,
  scene,
  selectedId,
  selection,
  bid,
  onSelectBid,
  edit,
  clearPose,
  status,
  boneStatus,
  onBone,
  onDeleteBone,
  onDelete,
  onGroup,
  onBindPart,
}: {
  stage: ReturnType<typeof useStage>;
  t: number;
  scene: ReturnType<typeof sceneStore.get>['scene'];
  selectedId: string | null;
  selection: Selection;
  bid: string | null;
  onSelectBid: (bid: string | null) => void;
  edit: ReturnType<typeof useEditClip>['edit'];
  clearPose: (clipId: string) => void;
  status: string | undefined;
  boneStatus: string | undefined;
  onBone: ReturnType<typeof useBoneEdit>['edit'];
  onDeleteBone: (kind: string, bone: string) => void;
  onDelete: (id: string) => void;
  onGroup: (mode: 'group' | 'ungroup') => void;
  onBindPart: (kind: string, part: string, bone: string | null) => void;
}) {
  const clip = stage === null ? null : clipAt(stage, t).clip;
  const beats = stage?.project.beats?.beats ?? [];
  // 选中骨 → 它的原型文件与骨长（B7j）：改一根本该只改这一份，找不到就不给控件，
  // 而不是给一个"点了没反应"的输入框。
  const ref = selection.bones[0] ?? null;
  const picked =
    ref === null || stage === null
      ? undefined
      : frameAt(stage, t).instances.find((view) => view.id === ref.instance);
  const found = picked === undefined || scene === null ? null : findProto(scene, picked.proto);
  const node =
    ref === null || found === null ? undefined : boneTreeOf(found.proto).find((item) => item.id === ref.bone);
  // 换父骨的可选项（B8d1）：下拉里不许出现自己与后代，剪枝在 `parentChoicesOf` 里做一次。
  const parent =
    ref === null || found === null ? undefined : parentChoicesOf(boneTreeOf(found.proto), ref.bone);
  // 选中骨 → 它那份素材的部件与各自的骨（2026-12-12）：绑定是**素材**的事实（`part.bone`，
  // draw 的 `shape.binds`），所以这里列的是"这块几何挂在哪根骨上"，不是"这个实例吃哪几根骨"。
  // 拿不到原型（code 原型 / 实例不在本帧）就不给这一区。
  const parts = found === null ? undefined : partBindsOf(found.proto);
  // 骨架树（批量换父的候选）与选中骨自己的静息角 / 骨名（F7）：都来自同一份 `boneTreeOf`。
  const tree = found === null ? undefined : boneTreeOf(found.proto);
  return (
    <div className="docks" data-testid="docks">
      <DockFrame id="props" title="属性">
        <Inspector
          clip={clip}
          instanceId={selectedId}
          bones={selection.bones}
          boneKind={picked?.proto ?? null}
          boneLen={node?.len ?? null}
          boneParent={parent}
          onBone={onBone}
          onDeleteBone={onDeleteBone}
          bid={bid}
          onSelectBid={onSelectBid}
          onEdit={edit}
          status={selection.bones.length > 0 ? (boneStatus ?? status) : status}
          onDelete={onDelete}
          shapes={selection.shapes}
          grouped={selection.shapes.some((id) => scene?.groups.has(id) === true)}
          onGroup={onGroup}
          parts={parts}
          onBindPart={onBindPart}
          boneRestAng={node === undefined ? undefined : node.ang}
          boneName={node === undefined ? undefined : node.name}
          picked={selection.bones}
          nodes={tree}
          onClearPose={clip === null ? undefined : () => clearPose(clip.id)}
        />
      </DockFrame>
      <DockFrame id="timeline" title="时间轴">
        <TimelineDock clip={clip} instanceId={selectedId} beats={beats} onEdit={edit} />
      </DockFrame>
    </div>
  );
}
