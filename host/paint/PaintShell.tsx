// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半），不知道"段 / 时间轴 / 播放 / 实例"。
// 素材 = 本工程里的一份原型（`proto.json`），每份素材自己一张骨；一工程多素材由**选择**解决。
// 剪辑从工程拿素材、按 `pose:<骨>` 编排，是另一页（用户第 4 次讲的职责线）。
import { useEffect, useState } from 'react';
import { useSnap } from '../store/useSnap.ts';
import { edgeDockActions } from './docks/paint-edge-actions.ts';
import { sceneStore } from '../scene-store.ts';
import type { SceneState } from '../scene-store.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { useBoneEdit } from './hooks/useBoneEdit.ts';
import { useProtoCreate } from './hooks/useProtoCreate.ts';
import { findProto } from '../lookup.ts';
import { gotoPage, urlParamOf } from '../nav.ts';
import { boneTreeOf, editBoneOf } from '../../runtime/bones.ts';
import { brushDockProps, usePaintBrushSession } from './hooks/paint-brush-session.ts';
import { fieldDockProps } from './canvas/paint-field-props.ts';
import { focusLayerOf } from './canvas/paint-layer-focus.ts';
import { stagePropsOf } from './canvas/paint-stage-props.ts';
import { usePaintFacePick } from './hooks/usePaintFacePick.ts';
import { usePaintDraft } from './hooks/usePaintDraft.ts';
import { usePaintProject } from './hooks/usePaintProject.ts';
import { usePaintPull } from './hooks/usePaintPull.ts';
import { usePaintPreview } from './hooks/usePaintPreview.ts';
import { usePaintNudge } from './hooks/usePaintNudge.ts';
import { usePaintRef } from './hooks/usePaintRef.ts';
import { usePaintLog } from './hooks/usePaintLog.ts';
import { PaintLogDock } from './docks/PaintLogDock.tsx';
import { RefDock } from './docks/RefDock.tsx';
import { objectLiveEditOf, shownSceneOf } from './ops/paint-live-edit.ts';
import { usePaintUndo } from './hooks/usePaintUndo.ts';
import { usePaintHistory } from './hooks/usePaintHistory.ts';
import type { Box } from '../../contract/types.ts';
import { PaintCanvas } from './canvas/PaintCanvas.tsx';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { PaintSide } from './docks/PaintSide.tsx';
import { PaintDocks, PaintLayoutChrome, PaintPicker, PaintRail, PaintStage, PaintStatusBar, PaintToolbar } from './PaintChrome.tsx';
import { PageOverlays } from '../components/ui/PageOverlays.tsx';
import { docksPropsOf } from './docks/paint-right-props.tsx';
import { PaintSideBlock } from './docks/PaintSideBlock.tsx';
import type { PaintView } from './PaintChrome.tsx';
import type { PaintAddMode, PaintEditSub } from './canvas/paint-points.ts';
import type { PaintCreateTool } from './ops/paint-create.ts';
import { usePaintKeys } from './hooks/paint-keys.ts';
import { useDockWidth, usePaintTree } from './hooks/use-paint-layout.ts';
import type { PaintMode } from './hooks/paint-keys.ts';
import { usePaintMode } from './hooks/usePaintMode.ts';
import { hintOf, statusOf } from './ops/paint-status.ts';
import { paintPolicyFor } from './ops/paint-policy-input.ts';
import { layerEditOf } from '../../runtime/interpreters/layers.ts';
import type { LayerEdit } from '../../runtime/interpreters/layers.ts';
import { nextEdges, nextFaces, paintActions, pointCountOf } from './ops/paint-mutations.ts';
import { usePaintCreateSession } from './hooks/usePaintCreateSession.ts';
import { usePaintBoneChain } from './hooks/usePaintBoneChain.ts';
import { usePaintIk } from './hooks/usePaintIk.ts';
import { usePaintPose } from './hooks/usePaintPose.ts';
import { usePaintBind } from './hooks/usePaintBind.ts';
import { makeEditToolsPack, usePaintEditTools } from './hooks/use-paint-edit-tools.ts';
import { PaintWeightDock } from './docks/PaintWeightDock.tsx';
import { PaintSelectionDock } from './docks/PaintSelectionDock.tsx';
import { PaintBoneBatch } from './docks/PaintBoneBatch.tsx';
import { poseWeightMarks } from './canvas/paint-weight-marks.ts';
import type { PaintShow } from './docks/ViewDock.tsx';
import { usePaintDisplay } from './hooks/paint-display.ts';
import { usePaintSelection } from './hooks/usePaintSelection.ts';
import { isPaintPart, layerOfPart, paintScene } from './canvas/paint-scene.ts';

export function PaintShell() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  useSceneLoad(state.root);
  const hasRoot = state.root !== null && !state.loading && state.error === null;
  return hasRoot ? <PaintBody key={state.root} /> : <PaintEarly />;
}

/**
 * 没有工程 / 正在读 / 读失败。没有工程时给的是**同一个路径面板**（打开 / 新建），
 * 不是一句"URL 带 ?root="——draw 的 `railNew` 就是"新建工程 = 建一份素材"，
 * 这里如果只剩一个死说明，竖条上的"新建…/打开…"就没有落点。
 */
function PaintEarly() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  if (state.root === null) {
    return (
      <div className="shell" data-testid="paint-shell" data-state="no-root">
        <ProjectModal root={null} onOpen={(root) => sceneStore.set((prev) => ({ ...prev, root }))} />
      </div>
    );
  }
  return (
    <div className="shell" data-testid="paint-shell" data-state={state.loading ? 'loading' : 'error'}>
      <main className="empty">{state.loading ? `读取 ${state.root} …` : `读不进来：${state.error}`}</main>
    </div>
  );
}

/**
 * 台面的取数：状态（选哪份素材、哪个视图、选中的骨/部件、对象还是骨架、要不要路径面板）、
 * 写盘手柄、由状态算出的素材与骨树。`PaintBody` 只负责把这包东西交给五个块。
 */
function usePaintState() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const [kind, setKind] = useState<string | null>(() => urlParamOf('proto'));
  const [view, setView] = useState<PaintView>('assets'); const { open, setOpen, toggle: toggleTree } = usePaintTree(); const dockW = useDockWidth();
  const [point, setPoint] = useState<number | null>(null); const [point2, setPoint2] = useState<number | null>(null);
  const [edges, setEdges] = useState<readonly (readonly [number, number])[]>([]); const [faces, setFaces] = useState<readonly number[]>([]);
  /** 对象态拆面拾取（M1-09 · E11）：在等用户点哪一块实例上的哪个面。 */
  const [addMode, setAddMode] = useState<PaintAddMode | null>(null); const [superPick, setSuperPick] = useState(false);
  /** 创建拖框太小被丢弃的临时状态栏提示（工具保留，换工具即清）。 */
  const [createNote, setCreateNote] = useState<string | undefined>(undefined);
  const clearEditSelection = (): void => {
    setPoint(null); setPoint2(null); setEdges([]); setFaces([]); setAddMode(null);
  };
  const [createTool, setCreateTool] = useState<PaintCreateTool | null>(null);
  const [fieldOn, setFieldOn] = useState(false); const [fieldR, setFieldR] = useState(14);
  /** M3-01 视角锚定：换 key 就让画布 fit 到这个盒（层包围盒）。 */
  const [focus, setFocus] = useState<{ box: Box; key: number } | null>(null);
  const { pose, setPose, resetPose, beginPose, undoStep: poseUndo, redoStep: poseRedo, canUndo: poseCanUndo, canRedo: poseCanRedo } = usePaintPose(kind);
  const display = usePaintDisplay(); const log = usePaintLog();
  const [picker, setPicker] = useState<'open' | 'new' | null>(null); const [layer, setLayer] = useState<string | null>(null);
  const bones = useBoneEdit();
  const protoCreate = useProtoCreate();
  const sceneBase = paintScene(state, kind, null);
  const { part, bone, selParts, selBones, setPart, setBone, pickParts, pickPartsRaw, removePart, removeBone, clearSelection, syncParts } = usePaintSelection(sceneBase.found, clearEditSelection, (id) => layerOfPart(sceneBase, id), setLayer);
  const baseScene = paintScene(state, kind, bone);
  const { ik, ikOn, setIkChain, clearIk, toggleIk } = usePaintIk(baseScene.tree, bone, kind);
  const createSession = usePaintCreateSession(baseScene, bones, part, setPart, layer);
  useEffect(() => { setLayer(null); }, [kind]);
  useEffect(() => { setCreateNote(undefined); }, [createTool]);
  const boneChain = usePaintBoneChain(bones, baseScene, setBone);
  const { createOpts, setCreateOpt, pending, pendingScene, beginPending, commitPending, cancelPending } = createSession;
  const modeState = usePaintMode({
    tree: baseScene.tree,
    bone,
    setBone,
    clearPart: () => setPart(null),
    clearEditSelection,
    cancelPending,
    cancelBoneChain: boneChain.cancel,
    setCreateTool,
    resetPose,
  });
  const { mode, editSub, skeletonTab, setMode, setEditSub, setSkeletonTab } = modeState;
  const skeleton = mode === 'skeleton'; const edit = mode === 'edit';
  const draft = usePaintDraft(pendingScene, mode, bones, () => setMode('object'));
  // 对象态滑块的实时预览（M3-07）：拖动只改本地替身，松手才写一次盘（§6「不每帧 POST」）。
  const preview = usePaintPreview();
  const scene = shownSceneOf(draft, pendingScene, preview, bone);
  // kind 为空时画布已按「第一份素材」认到 current：把状态回填到同一口径，面板别再说「未选素材」。
  useEffect(() => {
    if (kind === null && scene.current !== null) setKind(scene.current);
  }, [kind, scene.current]);
  // 部件表以"当前可见的那份"为准（编辑态是草稿）：拆面会造出新部件，剪枝不能拿已提交版本当权威。
  // 写在渲染里只改 ref，紧接着的选择集剪枝 effect 就能读到。
  syncParts(scene.found?.proto.engine === 'fig' ? scene.found.proto.parts.map((item) => item.id) : null);

  const actionBones = { ...bones, edit: draft.edit, editResult: draft.editResult, editLive: draft.editLive, endLive: draft.endLive }; const refs = usePaintRef(scene.found?.proto ?? null); // M3-09：参考图坞 + 画布底图（工程级元数据，不进撤销）
  const actions = paintActions(scene.current, actionBones);
  const policy = paintPolicyFor(scene, mode, editSub, skeletonTab, bone, part, layer, selParts.length || (part === null ? 0 : 1), selBones.length || (bone === null ? 0 : 1));
  const bind = usePaintBind(actions.onBindParts, selParts, selBones, part, mode);
  const undo = usePaintUndo(draft, () => { setBone(null); setPart(null); setMode('object'); });
  const history = usePaintHistory(mode, draft, { undoStep: poseUndo, redoStep: poseRedo, canUndo: poseCanUndo, canRedo: poseCanRedo }, undo);
  const nudge = usePaintNudge({ proto: scene.found?.proto.engine === 'fig' ? scene.found.proto : null, pose, edit, selParts, part, point, point2, apply: actions.onPartEdit }); // M3-08：步长在右键面板改，缩放由画布回填（scaleRef）
  const { weight, split, brush } = usePaintEditTools(makeEditToolsPack({
    mode, setMode, setBone, setCreateTool, cancelPending, setAddMode, setEditSub,
    selParts, selBones, actions, clearSelection, history, nudge,
    weight: [scene.found?.proto ?? null, scene.current, bone, mode, editSub, policy.actions.weight, actionBones.edit],
    facePick: [mode === 'object'],
    brush: [{ found: scene.found, mode, part, layer, commit: actions.onBrushCommit, commitErase: actions.onEraseStrokes, setPart }],
    deleteSel: { mode, part, point, edges, faces, editSub },
    setPoint, setPoint2, setEdges, setFaces,
  }));
  const { newProto, openProject, duplicateProto, renameProto, deleteProto } = usePaintProject(protoCreate, setKind, setBone, setPart, setMode, setPicker, log.push);
  /** 迁入实例（M3-04）：拾取态在 `usePaintPull`，这里只把写盘动作接上。 */
  const { pull, pullMsg, togglePull, pullPart } = usePaintPull(mode, kind, actions.onPartPull);
  /** 图层行准星：把视图锚定到这一层（空层 / 非 fig 素材不动）。 */
  const focusLayer = (layerId: string): void => focusLayerOf(scene, pose, setFocus, layerId);
  return { state, kind, setKind, view, setView, open, setOpen, toggleTree, dockW, bone, setBone, part, setPart, pickParts, pickPartsRaw, removePart, removeBone, clearSelection, selParts, selBones, layer, setLayer, point, setPoint, point2, setPoint2, editSub, setEditSub, edges, setEdges, faces, setFaces, split, brush, addMode, setAddMode, superPick, setSuperPick, createNote, setCreateNote, mode, setMode, skeleton, edit, skeletonTab, setSkeletonTab, pose, setPose, resetPose, ik, ikOn, setIkChain, clearIk, toggleIk, createTool, setCreateTool, createOpts, setCreateOpt, ...display, picker, setPicker, openProject, bones: actionBones, protoCreate, newProto, scene, actions, policy, weight, bindPick: bind.on !== null, bindPickMode: bind.on, toggleBind: bind.toggle, bindCancel: bind.cancel, onBindBone: bind.pickBone, onBindPart: bind.pickPart, draftDirty: mode === 'edit' && draft.dirty, draftStatus: mode === 'edit' ? draft.status : undefined, commitDraft: draft.commit, cancelDraft: draft.cancel, undo: history.undo, undoStatus: history.status ?? undo.status, undoBusy: undo.busy, fieldOn, fieldR, setFieldOn, setFieldR, focus, focusLayer, nudge, liveEdit: objectLiveEditOf(pendingScene.current, scene.found?.proto, preview, actions), pull, togglePull, pullPart, pullMsg, redo: history.redo, canUndo: history.canUndo, canRedo: history.canRedo, refs, log, duplicateProto, renameProto, deleteProto, beginPose, pending, commitPending, cancelPending, beginPending, boneChain, addRoot: () => { void boneChain.addRoot().then((ok) => { if (ok) draft.reset(); }); } };
}
/** 台面状态这一包的形状（`paint-stage-props` 等纯拼装文件用它当参数类型）。 */
export type PaintState = ReturnType<typeof usePaintState>;
/**
 * 台面本体：把 `usePaintState` 那一包交给竖条 / 工具条 / 画布 / 坞 / 侧栏 / 路径面板。
 * 快捷键与按钮同源：Tab 对象↔编辑，Esc 逐级退，1 进编辑（draw 的 Tab / Esc / 1/2/3，见 draw-interact §10）。
 */
function PaintBody() {
  const paint = usePaintState();
  const { view, setView, open, setOpen, toggleTree, dockW, bone, part, setPart, selParts, selBones, layer, mode, setMode, skeleton, edit, editSub, setEditSub, fit, newProto, scene, policy, bindPick, superPick, draftStatus, draftDirty, commitDraft, cancelDraft, addMode, undo, undoStatus, undoBusy, pending, boneChain, pull, pullMsg } = paint;
  const { current, total } = scene;
  // M3-10 日志：状态栏每出一条新话就记一条（去重与上限在 `usePaintLog`，这里只递文案）。
  const statusText = draftStatus ?? (boneChain.count > 0 ? `骨链：${boneChain.count} 点 · 未保存（完成才写盘）` : pending !== null ? `已生成「${pending.part.name ?? pending.id}」 · 未保存（完成才写盘）` : draftDirty ? '编辑中 · 未保存（点「完成」才写盘）' : (undoStatus ?? pullMsg ?? paint.createNote ?? statusOf(paint)));
  const pushLog = paint.log.push;
  // 写盘那句话在 `useBoneEdit` 里更细（"已删部件 board"），状态栏只显示兜底文案；
  // 两处都递进来，日志才看得出"这一步到底写了什么"。
  const detail = paint.bones.status;
  useEffect(() => { pushLog(statusText); }, [statusText, pushLog]);
  useEffect(() => { if (detail !== undefined) pushLog(detail); }, [detail, pushLog]);
  return (
    <div
      className="shell"
      data-testid="paint-shell"
      data-state="ready"
      data-kind={current ?? ''}
      data-bone={bone ?? ''}
      data-part={part ?? ''}
      data-mode={mode}
      data-side={open ? view : 'closed'}
      /* 树收起来（Ctrl+B）画布从 892 撑到 1092；检查器宽度用户拖过就按拖的来（260–360）。 */
      data-tree={open ? 'on' : 'off'}
      style={{ gridTemplateColumns: `48px ${open ? '200px' : '0px'} minmax(0, 1fr) ${dockW.width}px` }}
    >
      <PaintRail
        open={open}
        view={view}
        count={total}
        onView={(next) => { setView(next); setOpen(true); }}
        onToggle={toggleTree}
        onClip={() => gotoPage('app')}
        onNewProto={newProto}
      />
      {/* 检查器左缘的拖宽把手 + 树收起后的展开把手 */}
      <PaintLayoutChrome dockW={dockW} treeOpen={open} onToggleTree={toggleTree} />
      <PaintToolbar
        skeleton={skeleton}
        edit={edit}
        current={current}
        part={part}
        selected={selParts.length + selBones.length}
        editSub={editSub}
        onSub={setEditSub}
        onSkeleton={(next) => setMode(next ? 'skeleton' : 'object')}
        onEdit={(next) => setMode(next ? 'edit' : 'object')}
        editAction={policy.actions.enterEdit}
        onFit={fit}
        bindPick={bindPick}
        bindAction={policy.actions.bind}
        onBind={paint.toggleBind}
        dirty={draftDirty}
        onDone={commitDraft}
        onCancel={cancelDraft}
        onUndo={undo}
        onRedo={paint.redo}
        canUndo={paint.canUndo}
        canRedo={paint.canRedo}
        undoBusy={undoBusy}
        subLocked={isPaintPart(scene.found, part)}
      />
      <PaintStageBlock paint={paint} />
      <PaintRight paint={paint} />
      <PaintStatusBar hint={hintOf(mode, editSub, addMode, bindPick, superPick, pull !== null, paint.bindPickMode)} status={statusText} />
      <PageOverlays />
    </div>
  );
}

/** 画布这一块：props 的拼装搬到 `paint-stage-props.ts`，这里只负责挂上去。 */
function PaintStageBlock({ paint }: { readonly paint: PaintState }) {
  return <PaintStage {...stagePropsOf(paint)} pullMode={paint.pull !== null} onPullPart={paint.pullPart} />;
}

/** 右侧三块（坞 / 侧栏 / 路径面板）。
 *
 * P2：坞的 40 多条 props → `docks/paint-right-props.tsx` 的 `docksPropsOf()`，
 * 侧栏 → `docks/PaintSideBlock.tsx`。这里只剩"挂三块"。 */
function PaintRight({ paint }: { readonly paint: PaintState }) {
  const { open, picker, setPicker, openProject } = paint;
  return (
    <>
      <PaintDocks {...docksPropsOf(paint)} />
      {open ? <PaintSideBlock paint={paint} /> : null}
      {picker === null ? null : (
        <PaintPicker mode={picker} root={paint.state.root} onDone={openProject} onClose={() => setPicker(null)} />
      )}
    </>
  );
}
