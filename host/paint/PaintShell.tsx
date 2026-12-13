// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半），不知道"段 / 时间轴 / 播放 / 实例"。
// 素材 = 本工程里的一份原型（`proto.json`），每份素材自己一张骨；一工程多素材由**选择**解决。
// 剪辑从工程拿素材、按 `pose:<骨>` 编排，是另一页（用户第 4 次讲的职责线）。
import { useEffect, useState } from 'react';
import { useSnap } from '../store/useSnap.ts';
import { edgeDockActions } from './paint-edge-actions.ts';
import { sceneStore } from '../app/state.ts';
import type { SceneState } from '../app/state.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { useBoneEdit } from '../app/hooks/useBoneEdit.ts';
import { useProtoCreate } from './useProtoCreate.ts';
import { findProto } from '../app/lookup.ts';
import { boneTreeOf } from '../../runtime/bones.ts';
import { brushDockProps, brushStageProps, usePaintBrushSession } from './paint-brush-session.ts';
import { fieldDockProps, fieldStageProps } from './paint-field-props.ts';
import { usePaintFacePick } from './usePaintFacePick.ts';
import { usePaintDraft } from './usePaintDraft.ts';
import { usePaintProject } from './usePaintProject.ts';
import { usePaintUndo } from './usePaintUndo.ts';
import { usePaintHistory } from './usePaintHistory.ts';
import type { Box } from '../../contract/types.ts';
import { PaintCanvas } from './PaintCanvas.tsx';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { PaintSide } from './PaintSide.tsx';
import { PaintDocks, PaintPicker, PaintRail, PaintStage, PaintStatusBar, PaintToolbar } from './PaintChrome.tsx';
import type { PaintView } from './PaintChrome.tsx';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { PaintCreateTool } from './paint-create.ts';
import { usePaintKeys } from './paint-keys.ts';
import type { PaintMode } from './paint-keys.ts';
import { usePaintMode } from './usePaintMode.ts';
import { hintOf, statusOf } from './paint-status.ts';
import { paintPolicyFor } from './paint-policy-input.ts';
import { nextEdges, nextFaces, paintActions, pointCountOf } from './paint-mutations.ts';
import { usePaintCreateSession } from './usePaintCreateSession.ts';
import { usePaintBoneChain } from './usePaintBoneChain.ts';
import { usePaintIk } from './usePaintIk.ts';
import { usePaintPose } from './usePaintPose.ts';
import { usePaintBind } from './usePaintBind.ts';
import { useEditDelete } from './usePaintEditDelete.ts';
import { usePaintWeightFor } from './usePaintWeightFor.ts';
import { PaintWeightDock } from './PaintWeightDock.tsx';
import { PaintSelectionDock } from './PaintSelectionDock.tsx';
import { PaintBoneBatch } from './PaintBoneBatch.tsx';
import { poseWeightMarks } from './paint-weight-marks.ts';
import type { PaintShow } from './ViewDock.tsx';
import { usePaintDisplay } from './paint-display.ts';
import { usePaintSelection } from './usePaintSelection.ts';
import { isPaintPart, layerOfPart, paintScene } from './paint-scene.ts';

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
  const [kind, setKind] = useState<string | null>(null);
  const [view, setView] = useState<PaintView>('assets'); const [open, setOpen] = useState(true);
  const [point, setPoint] = useState<number | null>(null); const [point2, setPoint2] = useState<number | null>(null);
  const [edges, setEdges] = useState<readonly (readonly [number, number])[]>([]); const [faces, setFaces] = useState<readonly number[]>([]);
  /** 对象态拆面拾取（M1-09 · E11）：在等用户点哪一块实例上的哪个面。 */
  const [addMode, setAddMode] = useState<PaintAddMode | null>(null); const [superPick, setSuperPick] = useState(false);
  const clearEditSelection = (): void => {
    setPoint(null); setPoint2(null); setEdges([]); setFaces([]); setAddMode(null);
  };
  const [createTool, setCreateTool] = useState<PaintCreateTool | null>(null);
  const [fieldOn, setFieldOn] = useState(false); const [fieldR, setFieldR] = useState(14);
  const { pose, setPose, resetPose, beginPose, undoStep: poseUndo, redoStep: poseRedo, canUndo: poseCanUndo, canRedo: poseCanRedo } = usePaintPose(kind);
  const display = usePaintDisplay();
  const [picker, setPicker] = useState<'open' | 'new' | null>(null); const [layer, setLayer] = useState<string | null>(null);
  const bones = useBoneEdit();
  const protoCreate = useProtoCreate();
  const sceneBase = paintScene(state, kind, null);
  const { part, bone, selParts, selBones, setPart, setBone, pickParts, pickPartsRaw, removePart, removeBone, clearSelection, syncParts } = usePaintSelection(sceneBase.found, clearEditSelection, (id) => layerOfPart(sceneBase, id), setLayer);
  const baseScene = paintScene(state, kind, bone);
  const { ik, ikOn, setIkChain, clearIk, toggleIk } = usePaintIk(baseScene.tree, bone, kind);
  const createSession = usePaintCreateSession(baseScene, bones, part, setPart, layer);
  useEffect(() => { setLayer(null); }, [kind]);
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
  const skeleton = mode === 'skeleton';
  const edit = mode === 'edit';
  const draft = usePaintDraft(pendingScene, mode, bones, () => setMode('object'));
  const scene = draft.proto !== null && draft.dirty && pendingScene.found !== null
    ? { ...pendingScene, found: { ...pendingScene.found, proto: draft.proto }, tree: boneTreeOf(draft.proto), node: boneTreeOf(draft.proto).find((item) => item.id === bone) ?? null }
    : pendingScene;
  // 部件表以"当前可见的那份"为准（编辑态是草稿）：拆面会造出新部件，剪枝不能拿已提交版本当权威。
  // 写在渲染里只改 ref，紧接着的选择集剪枝 effect 就能读到。
  syncParts(scene.found?.proto.engine === 'fig' ? scene.found.proto.parts.map((item) => item.id) : null);

  const actionBones = { ...bones, edit: draft.edit, editResult: draft.editResult, editLive: draft.editLive, endLive: draft.endLive };
  const actions = paintActions(scene.current, actionBones);
  const policy = paintPolicyFor(scene, mode, editSub, skeletonTab, bone, part, layer, selParts.length || (part === null ? 0 : 1), selBones.length || (bone === null ? 0 : 1));
  const bind = usePaintBind(actions.onBindParts, selParts, selBones, part, mode);
  const undo = usePaintUndo(draft, () => { setBone(null); setPart(null); setMode('object'); });
  const history = usePaintHistory(mode, draft, { undoStep: poseUndo, redoStep: poseRedo, canUndo: poseCanUndo, canRedo: poseCanRedo }, undo);
  usePaintKeys(mode, setMode, setBone, () => {
    setCreateTool(null);
    cancelPending();
    setAddMode(null);
  }, setEditSub, () => { if (selParts.length + selBones.length > 0) void actions.onDeleteSelection(selParts, selBones).then((ok) => { if (ok) clearSelection(); }); }, history.undo, history.redo);
  const weight = usePaintWeightFor(scene.found?.proto ?? null, scene.current, bone, mode, editSub, policy.actions.weight, actionBones.edit);
  useEditDelete({ mode, part, point, edges, faces, editSub }, actions, (kind) => {
    if (kind === 'point') { setPoint(null); setPoint2(null); } else if (kind === 'edge') setEdges([]);
    else setFaces([]);
  });
  const split = usePaintFacePick(mode === 'object');
  const brush = usePaintBrushSession({ found: scene.found, mode, part, layer, commit: actions.onBrushCommit, commitErase: actions.onEraseStrokes, setPart });
  const { newProto, openProject } = usePaintProject(protoCreate, setKind, setBone, setPart, setMode, setPicker);  return { state, kind, setKind, view, setView, open, setOpen, bone, setBone, part, setPart, pickParts, pickPartsRaw, removePart, removeBone, clearSelection, selParts, selBones, layer, setLayer, point, setPoint, point2, setPoint2, editSub, setEditSub, edges, setEdges, faces, setFaces, split, brush, addMode, setAddMode, superPick, setSuperPick, mode, setMode, skeleton, edit, skeletonTab, setSkeletonTab, pose, setPose, resetPose, ik, ikOn, setIkChain, clearIk, toggleIk, createTool, setCreateTool, createOpts, setCreateOpt, ...display, picker, setPicker, openProject, bones: actionBones, protoCreate, newProto, scene, actions, policy, weight, bindPick: bind.on, toggleBind: bind.toggle, bindPart: bind.pick, draftDirty: mode === 'edit' && draft.dirty, draftStatus: mode === 'edit' ? draft.status : undefined, commitDraft: draft.commit, cancelDraft: draft.cancel, undo: history.undo, undoStatus: history.status ?? undo.status, undoBusy: undo.busy, fieldOn, fieldR, setFieldOn, setFieldR, redo: history.redo, canUndo: history.canUndo, canRedo: history.canRedo, beginPose, pending, commitPending, cancelPending, beginPending, boneChain, addRoot: () => { void boneChain.addRoot().then((ok) => { if (ok) draft.reset(); }); } };
}
/**
 * 台面本体：把 `usePaintState` 那一包交给竖条 / 工具条 / 画布 / 坞 / 侧栏 / 路径面板。
 * 快捷键与按钮同源：Tab 对象↔编辑，Esc 逐级退，1 进编辑（draw 的 Tab / Esc / 1/2/3，见 draw-interact §10）。
 */
function PaintBody() {
  const paint = usePaintState();
  const { view, setView, open, setOpen, bone, part, setPart, selParts, selBones, layer, mode, setMode, skeleton, edit, editSub, setEditSub, fit, newProto, scene, policy, bindPick, superPick, draftStatus, draftDirty, commitDraft, cancelDraft, addMode, undo, undoStatus, undoBusy, pending, boneChain } = paint;
  const { current, total } = scene;
  return (
    <div
      className="shell" data-testid="paint-shell" data-state="ready"
      data-kind={current ?? ''}
      data-bone={bone ?? ''}
      data-part={part ?? ''}
      data-mode={mode}
      data-side={open ? view : 'closed'}
      style={{ gridTemplateColumns: `120px ${open ? '220px' : '0px'} minmax(0, 1fr) 300px` }}
    >
      <PaintRail
        open={open}
        view={view}
        count={total}
        onView={(next) => { setView(next); setOpen(true); }}
        onToggle={() => setOpen((prev) => !prev)}
        onNewProto={newProto}
      />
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
      <PaintStatusBar hint={hintOf(mode, editSub, addMode, bindPick, superPick)} status={draftStatus ?? (boneChain.count > 0 ? `骨链：${boneChain.count} 点 · 未保存（完成才写盘）` : pending !== null ? `已生成「${pending.part.name ?? pending.id}」 · 未保存（完成才写盘）` : draftDirty ? '编辑中 · 未保存（点「完成」才写盘）' : (undoStatus ?? statusOf(paint)))} />
    </div>
  );
}

/** 画布这一块；从 `PaintBody` 切出来只为压 80 行，取数与回调仍全从 `paint` 来。 */
function PaintStageBlock({ paint }: { readonly paint: ReturnType<typeof usePaintState> }) {
  const { bone, part, selParts, selBones, pickParts, clearSelection, skeleton, edit, editSub, addMode, point, point2, edges, faces, split, brush, createTool, createOpts, show, fitKey, setBone, setPart, setPoint, setPoint2, setEdges, setFaces, setAddMode, actions, scene, beginPending, boneChain, bindPick, superPick, weight } = paint;
  const { pose, setPose, skeletonTab, ik, ikOn } = paint;
  const { found, width, height } = scene;
  return (
    <PaintStage
      found={found}
      width={width}
      height={height}
      bone={bone}
      selBones={selBones}
      part={part}
      parts={selParts}
      onPickParts={pickParts}
      skeleton={skeleton}
      edit={edit}
      editSub={editSub}
      skeletonTab={skeletonTab}
      weight={weight}
      tree={scene.tree}
      pose={pose}
      ik={ik}
      ikOn={ikOn}
      bindPick={bindPick}
      superPick={superPick}
      onSuperPick={(next) => {
        // 超级选择和绑定拾取互斥：进超级选择先把绑定拾取收掉。
        if (next && bindPick) paint.toggleBind();
        paint.setSuperPick(next);
      }}
      onBindPart={paint.bindPart}
      addMode={addMode}
      point={point}
      point2={point2}
      edges={edges}
      faces={faces}
      createTool={createTool}
      createOpts={createTool === null ? {} : createOpts[createTool]}
      showGrid={show.grid}
      showAxes={show.axes}
      fitKey={fitKey}
      finishKey={boneChain.finishKey}
      cancelKey={boneChain.cancelKey}
      onPick={setBone}
      onPickPart={setPart}
      onAng={actions.onAng}
      onPose={(_boneId, next) => setPose(next)}
      onPoseBegin={paint.beginPose}
      onBox={actions.onBox} onBoxes={actions.onBoxes} onRotates={actions.onRotates} onScales={actions.onScales} onRigs={actions.onRigs}
      onDraftPart={beginPending}
      onDraftBone={boneChain.draft}
      onBoneDraft={boneChain.onCount}
      onPickPoint={setPoint}
      onPickSecond={(index) => setPoint2(index)}
      onAddPoint={(part, point) => { actions.onAddPoint(part, point); setPoint(pointCountOf(found, part)); setAddMode(null); }}
      onPickEdge={(edge, additive) => setEdges((prev) => nextEdges(prev, edge, additive))}
      onPickFace={(hit, additive) => setFaces((prev) => nextFaces(prev, hit, additive))}
      {...brushStageProps(brush)}
      {...fieldStageProps(paint, part, isPaintPart(found, part))}
      facePick={split.facePick}
      onPickFaceSplit={(id, face) => {
        split.stop();
        void actions.onSplitFace(id, [face]).then((ids) => { const next = ids[0]; if (next !== undefined) { setPart(next); setFaces([]); } });
      }}
      onPoints={actions.onPoints}
      onInsertPoint={(part, a, b, point) => { actions.onInsertPoint(part, a, b, point); setPoint(a + 1); }}
      onReorder={actions.onReorder}
      onDuplicate={actions.onDuplicate}
      onDeleteSelected={() => { void actions.onDeleteSelection(selParts, selBones).then((ok) => { if (ok) clearSelection(); }); }}
    />
  );
}

/** 右侧三块（坞 / 侧栏 / 路径面板）；单独成函数只是为了把 `PaintBody` 压回 80 行硬线。 */
function PaintRight({ paint }: { readonly paint: ReturnType<typeof usePaintState> }) {
  const { state, kind, view, open, picker, bone, part, selParts, selBones, removePart, removeBone, clearSelection, pickPartsRaw, layer, setLayer, point, point2, setPoint2, editSub, edges, setEdges, faces, setFaces, addMode, setAddMode, setEditSub, skeleton, edit, mode, skeletonTab, setSkeletonTab, pose, resetPose, ik, ikOn, setIkChain, clearIk, toggleIk, createTool, setCreateTool, createOpts, setCreateOpt, show, setShow, setBone, setPart, setKind, setPicker, newProto, openProject, actions, policy, scene, pending, commitPending, cancelPending, boneChain, addRoot, weight } = paint;
  const { found, tree, node } = scene;
  const boneBatch = edit && editSub === 'bone' && selBones.length > 0 && found?.proto.engine === 'fig'
    ? <PaintBoneBatch
        proto={found.proto}
        bones={selBones}
        onEdit={(change) => { if (scene.current !== null) void actions.onBone(scene.current, change); }}
        showBuffer={weight.showBuffer}
        onShowBuffer={weight.setShowBuffer}
      />
    : null;
  const selectionDock = selParts.length + selBones.length > 1 || (mode === 'object' && selBones.length > 0) ? (
    <PaintSelectionDock found={found} parts={selParts} bones={selBones} boneBatch={boneBatch} onClear={clearSelection}
      onRemovePart={removePart} onRemoveBone={removeBone} unbindReason={policy.actions.unbind.reason}
      onDeleteSelected={() => { void actions.onDeleteSelection(selParts, selBones).then((ok) => { if (ok) clearSelection(); }); }}
      onUnbind={() => { actions.onUnbind(selParts, selBones); }} onGroup={() => { void actions.onGroup(selParts); }}
      onUngroup={() => { void actions.onUngroup(selParts).then((ids) => { if (ids.length > 0) pickPartsRaw(ids, false); }); }} onArea={(op, ids) => { void actions.onArea(op, ids).then((next) => { if (next.length > 0) pickPartsRaw(next, false); }); }} />
  ) : null;
  return (
    <>
      <PaintDocks
        found={found}
        node={node}
        tree={tree}
        bone={bone}
        part={part}
        layer={layer}
        skeleton={skeleton}
        policy={paint.policy}
        edit={edit}
        editSub={editSub}
        skeletonTab={skeletonTab}
        onSkeletonTab={setSkeletonTab}
        onEnterBone={() => setEditSub('bone')}
        pose={pose}
        ik={ik}
        ikOn={ikOn}
        weightDock={<PaintWeightDock weight={weight} node={node} path={found?.path ?? ''} onBone={actions.onBone} />}
        selectionDock={selectionDock}
        weightMarks={poseWeightMarks({ weight })}
        onResetPose={resetPose}
        onSetIk={setIkChain}
        onClearIk={clearIk}
        onToggleIk={toggleIk}
        addMode={addMode}
        point={point}
        point2={point2}
        edges={edges}
        faces={faces}
        createTool={createTool}
        createOpts={createTool === null ? {} : createOpts[createTool]}
        hasPending={pending !== null}
        bonePending={boneChain.count > 0}
        pendingName={pending?.part.name ?? null}
        onFinishCreate={boneChain.count > 0 ? boneChain.finish : commitPending}
        onCancelCreate={boneChain.count > 0 ? boneChain.cancel : cancelPending}
        show={show}
        onShow={setShow}
        onTool={setCreateTool}
        onCreateOpt={(next) => {
          if (createTool !== null) setCreateOpt(createTool, next);
        }}
        onAddRoot={addRoot}
        onAddMode={setAddMode}
        onConnect={(a, b) => {
          if (part !== null) actions.onConnect(part, a, b);
          setPoint2(null);
        }}
        onPick={setBone}
        onBone={(path, change) => { const before = change.k === 'delete' ? scene.tree.find((item) => item.id === change.bone) : null; void actions.onBone(path, change)?.then((ok) => { if (ok === true && change.k === 'delete') setBone(before?.parent ?? scene.tree.find((item) => item.id !== change.bone)?.id ?? null); }); }}
        onBindPart={actions.onBindPart}
        onUnbind={(id) => { actions.onUnbind([id], []); }}
        onPickPart={setPart}
        facePick={paint.split.facePick}
        onSplitFacePick={paint.split.start}
        onBox={actions.onBox}
        onRadius={actions.onRadius}
        onStyle={actions.onStyle}
        onRename={actions.onRename}
        onDeletePart={(id) => {
          void actions.onDeletePart(id).then((ok) => {
            if (ok) setPart(null);
          });
        }}
        {...brushDockProps(paint.brush)}
        {...fieldDockProps(paint)}
        {...edgeDockActions(actions, part, edges, () => setEdges([]), faces, () => setFaces([]), (id) => { setPart(id); setFaces([]); })}
      />      {open ? (
        <PaintSide
          state={state}
          kind={kind}
          view={view}
          part={part} onPickPart={setPart}
          layer={layer}
          onPickLayer={(id) => { setLayer(id); setPart(null); }}
          onLayerAdd={() => { void actions.onLayer({ k: 'layerAdd' }).then((id) => { if (id !== null) setLayer(id); }); }}
          onLayerDup={(id) => { void actions.onLayer({ k: 'layerDup', layer: id }).then((next) => { if (next !== null) setLayer(next); }); }}
          onLayerDelete={(id) => { void actions.onLayer({ k: 'layerDelete', layer: id }).then(() => { setLayer(null); setPart(null); }); }}
          onLayerEdit={(change) => { void actions.onLayer(change); }}
          onPick={(next) => {
            setKind(next);
            setBone(null);
            setPart(null);
            setLayer(null);
          }}
          onNewProto={newProto}
          onNewProject={() => setPicker('new')}
          onOpenProject={() => setPicker('open')}
        />
      ) : null}
      {picker === null ? null : (
        <PaintPicker mode={picker} root={state.root} onDone={openProject} onClose={() => setPicker(null)} />
      )}
    </>
  );
}
