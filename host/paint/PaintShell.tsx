// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半），不知道"段 / 时间轴 / 播放 / 实例"。
// 素材 = 本工程里的一份原型（`proto.json`），每份素材自己一张骨；一工程多素材由**选择**解决。
// 剪辑从工程拿素材、按 `pose:<骨>` 编排，是另一页（用户第 4 次讲的职责线）。
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { FilletSessions } from './docks/fillet-session.ts';
import { useSnap } from '../store/useSnap.ts';
import { edgeDockActions } from './docks/paint-edge-actions.ts';
import { sceneStore } from '../scene-store.ts';
import type { SceneState } from '../scene-store.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { useStage } from '../app/hooks/useStage.ts';
import { useBoneEdit } from './hooks/useBoneEdit.ts';
import { useProtoCreate } from './hooks/useProtoCreate.ts';
import { findProto } from '../lookup.ts';
import { urlParamOf } from '../nav.ts';
import { boneSticksOf, boneTreeOf, editBoneOf } from '../../runtime/bones.ts';
import { brushDockProps, usePaintBrushSession } from './hooks/paint-brush-session.ts';
import { fieldDockProps } from './canvas/paint-field-props.ts';
import { focusLayerOf } from './canvas/paint-layer-focus.ts';
import { stagePropsOf } from './canvas/paint-stage-props.ts';
import { IDENTITY_FRAME, cornersOf } from '../../runtime/interpreters/fig-frames.ts';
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
import type { Clip } from '../../contract/schema/clip.ts';
import { PaintCanvas } from './canvas/PaintCanvas.tsx';
import { ClipCanvas } from './canvas/ClipCanvas.tsx';
import type { ClipCamera } from './canvas/clip-camera.ts';
import { cameraFromProject, commitClipCamera } from './clip/clip-camera-store.ts';
import { useClipPlayback } from './clip/useClipPlayback.ts';
import { ClipPoseDock } from './clip/ClipPoseDock.tsx';
import { ClipPlayBar } from './clip/ClipPlayBar.tsx';
import { spansOf } from './clip/timeline-model.ts';
import { timelineStore } from '../app/state.ts';
import { dispatchSession } from '../app/commands.ts';
import { setStatusToast, useStatus } from '../app/status.ts';
import type { Stage } from '../../runtime/render.ts';
import { CameraDock } from './docks/CameraDock.tsx';
import { ClipTimeline } from './clip/ClipTimeline.tsx';
import { ClipInstanceDock } from './clip/ClipInstanceDock.tsx';
import { ClipInfoDock } from './clip/ClipInfoDock.tsx';
import { ClipAddDock } from './clip/ClipAddDock.tsx';
import type { ClipAddDockProps } from './clip/ClipAddDock.tsx';
import { clipProtoKinds, placementFor } from './clip/clip-add.ts';
import type { InstanceDraft } from './clip/clip-transform.ts';
import { useInstanceEdit } from '../app/hooks/useInstanceEdit.ts';
import { useSubEdit } from '../app/hooks/useSubEdit.ts';
import { freshId } from '../app/patch.ts';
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
import { useDockWidth, usePaintRail, usePaintTree } from './hooks/use-paint-layout.ts';
import { useDocksTop } from './hooks/useDocksTop.ts';
import { useDockLayout } from './docks/dock-layout.ts';
import { CLIP_DOCK_INITIAL, CLIP_DOCK_MENU } from './docks/dock-layout.ts';
import type { PaintDockLayout } from './docks/dock-layout.ts';
import { DockGateContext } from './docks/dock-gate.ts';
import type { DockGate } from './docks/dock-gate.ts';
import { ViewDock } from './docks/ViewDock.tsx';
import { offToolsOnClose } from './docks/dock-close.ts';
import { exposePaintLab } from './paint-lab.ts';
import type { PaintLabBone, PaintLabPart } from './paint-lab.ts';
import { readEditView } from './canvas/paint-test-hook.ts';
import { partFromDrag, partFromPoints } from './ops/paint-create.ts';
import { useDockEvents } from './docks/dock-events.ts';
import { DockMenu } from './docks/DockMenu.tsx';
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
      <main>{state.loading ? `读取 ${state.root} …` : `读不进来：${state.error}`}</main>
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
  const [selPoints, setSelPoints] = useState<readonly number[]>([]);
  // point / point2 仍对外保持原来的"第一个 / 第二个点"口径（连接两点 / 方向键 / 单测钩子），
  // 但底层改成列表：框选一次能选任意多个点，前两个自动占位给旧接口。
  const point = selPoints[0] ?? null; const point2 = selPoints[1] ?? null;
  const setPoint = (index: number | null): void => { setSelPoints(index === null ? [] : [index]); };
  const setPoint2 = (index: number | null): void => {
    setSelPoints((prev) => {
      if (index === null) return prev.slice(0, 1);
      return prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index];
    });
  };
  const pickPoints = (indices: readonly number[], additive: boolean): void => {
    const uniq = [...new Set(indices)];
    setSelPoints((prev) => (additive ? [...new Set([...prev, ...uniq])] : uniq));
  };
  const [edges, setEdges] = useState<readonly (readonly [number, number])[]>([]); const [faces, setFaces] = useState<readonly number[]>([]);
  /** 对象态拆面拾取（M1-09 · E11）：在等用户点哪一块实例上的哪个面。 */
  const [addMode, setAddMode] = useState<PaintAddMode | null>(null); const [superPick, setSuperPick] = useState(false);
  /** 创建拖框太小被丢弃的临时状态栏提示（工具保留，换工具即清）。 */
  const [createNote, setCreateNote] = useState<string | undefined>(undefined);
  const clearEditSelection = (): void => {
    setPoint(null); setPoint2(null); setEdges([]); setFaces([]); setAddMode(null);
  };
  const [createTool, setCreateTool] = useState<PaintCreateTool | null>(null);
  /** 「创建」开着（工具条那颗点亮）：还没挑类型时 createTool 是 null —— 坞里只摆「可创建类别」。 */
  const [createOpen, setCreateOpen] = useState(false);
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
  const createSession = usePaintCreateSession(baseScene, bones, part, setPart, layer);
  useEffect(() => { setLayer(null); }, [kind]);
  useEffect(() => { setCreateNote(undefined); }, [createTool]);
  const boneChain = usePaintBoneChain(bones, baseScene, setBone);
  const { createOpts, setCreateOpt, pending, pendingScene, beginPending, commitPending, cancelPending } = createSession;
  /** 工具条「创建」：点亮时不预选任何类型（坞里只摆「可创建类别」）；再点关掉并丢掉待定件。 */
  const toggleCreate = (): void => {
    if (createOpen) { setCreateOpen(false); setCreateTool(null); cancelPending(); boneChain.cancel(); }
    else { setCreateOpen(true); setCreateTool(null); }
  };
  /** 坞里点类型：选中该类别并保证「创建」开着；传 null = 取消选中，回到只摆类型那一步。 */
  const chooseCreateTool = (tool: PaintCreateTool | null): void => {
    setCreateTool(tool);
    if (tool !== null) setCreateOpen(true);
  };
  /** 退出创建（Esc / 切模式 / 点「选择」/ 关掉创建坞）：类别与待定件一起收。 */
  const exitCreate = (): void => {
    setCreateOpen(false); setCreateTool(null); cancelPending();
  };
  /** 「完成」：待定件写盘成功才退创建（服务端没收下就留在原地，还能再点）。
   *  这里不能顺手调 cancelPending：它闭包里还是提交前的 part，会把刚落盘并选中的那件取消选中。 */
  const finishCreate = (): Promise<boolean> => commitPending().then((ok) => {
    if (ok) { setCreateOpen(false); setCreateTool(null); }
    return ok;
  });
  /** 外部（模式迁移 / Esc）说「退创建」时统一走 exitCreate，别让 createOpen 和 createTool 打架。 */
  const applyCreateTool = (tool: PaintCreateTool | null): void => {
    if (tool === null) exitCreate();
    else chooseCreateTool(tool);
  };
  /** 骨架显隐（draw 的 `sk.visible`，本页会话态不写盘）：图层列表顶上「骨架」行的眼睛按钮切换；
      换素材时回默认显示，别让上一份素材藏起来的骨架把新素材也藏了。 */
  const [bonesVisible, setBonesVisible] = useState(true);
  const toggleBones = (): void => setBonesVisible((prev) => !prev);
  const modeState = usePaintMode({
    tree: baseScene.tree,
    bone,
    part,
    say: (message, bad) => log.push(message, bad),
    bonesVisible,
    setBone,
    clearPart: () => setPart(null),
    clearEditSelection,
    cancelPending,
    cancelBoneChain: boneChain.cancel,
    setCreateTool: applyCreateTool,
    resetPose,
    setFieldOn,
  });
  const { mode, editSub, skeletonTab, setMode, setEditSub, setSkeletonTab } = modeState;
  const skeleton = mode === 'skeleton'; const edit = mode === 'edit';
  const draft = usePaintDraft(pendingScene, mode, bones, () => setMode('object'));
  // 对象态滑块的实时预览（M3-07）：拖动只改本地替身，松手才写一次盘（§6「不每帧 POST」）。
  const preview = usePaintPreview();
  // 圆角实时会话（draw `filletState`）：按素材/部件存基准快照；换素材 / 提交 / 取消时清掉。
  const filletSessions = useRef<FilletSessions>(new Map()).current;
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
  const { ik, ikOn, setIkChain, clearIk, toggleIk } = usePaintIk(
    scene.found?.proto.engine === 'fig' ? scene.found.proto : null,
    scene.tree,
    bone,
    (next) => {
      if (scene.current === null) return;
      void actions.onBone(scene.current, next === null ? { k: 'ik', chain: null } : { k: 'ik', chain: next.chain, enabled: next.enabled });
    },
  );
  const policy = paintPolicyFor(scene, mode, editSub, skeletonTab, bone, part, layer, selParts.length || (part === null ? 0 : 1), selBones.length || (bone === null ? 0 : 1), bonesVisible);
  const bind = usePaintBind(actions.onBindParts, selParts, selBones, part, mode, (children, parentId) => {
    if (scene.current !== null) void actions.onBone(scene.current, { k: 'parentAll', bones: children, parent: parentId });
  });
  const undo = usePaintUndo(draft, () => { setBone(null); setPart(null); setMode('object'); });
  const history = usePaintHistory(mode, draft, { undoStep: poseUndo, redoStep: poseRedo, canUndo: poseCanUndo, canRedo: poseCanRedo }, undo);
  const nudge = usePaintNudge({ proto: scene.found?.proto.engine === 'fig' ? scene.found.proto : null, pose, edit, selParts, part, point, point2, points: selPoints, apply: actions.onPartEdit }); // M3-08：步长在右键面板改，缩放由画布回填（scaleRef）
  const { weight, split, brush } = usePaintEditTools(makeEditToolsPack({
    mode, setMode, setBone, setCreateTool: applyCreateTool, cancelPending, setAddMode, setEditSub,
    selParts, selBones, actions, clearSelection, history, nudge,
    weight: [scene.found?.proto ?? null, scene.current, bone, mode, editSub, policy.actions.weight, actionBones.edit],
    facePick: [mode === 'object'],
    brush: [{ found: scene.found, mode, part, layer, viewScaleRef: nudge.scaleRef, commit: actions.onBrushCommit, commitErase: actions.onEraseStrokes, commitEraseAll: actions.onEraseStrokesAll, commitCutAll: actions.onCutStrokesAll, setPart }],
    deleteSel: { mode, part, point, point2, points: selPoints, edges, faces, editSub },
    setPoint, setPoint2, setEdges, setFaces,
  }));
  const { newProto, openProject, duplicateProto, renameProto, deleteProto } = usePaintProject(protoCreate, setKind, setBone, setPart, setMode, setPicker, log.push);
  /** 迁入实例（M3-04）：拾取态在 `usePaintPull`，这里只把写盘动作接上。 */
  const { pull, pullMsg, togglePull, pullPart } = usePaintPull(
    mode,
    kind,
    scene.found?.proto.engine === 'fig' ? scene.found.proto : null,
    actions.onPartPull,
  );
  /** 图层行准星：把视图锚定到这一层（空层 / 非 fig 素材不动）。 */
  const focusLayer = (layerId: string): void => focusLayerOf(scene, pose, setFocus, layerId);
  // 换素材时回默认显示，别让上一份素材藏起来的骨架把新素材也藏了；圆角会话也跟着清（别拿旧基准去还原新素材）。
  useEffect(() => { setBonesVisible(true); filletSessions.clear(); }, [scene.current, filletSessions]);
  return { state, kind, setKind, view, setView, open, setOpen, toggleTree, dockW, bonesVisible, toggleBones, bone, setBone, part, setPart, pickParts, pickPartsRaw, removePart, removeBone, clearSelection, selParts, selBones, layer, setLayer, point, setPoint, point2, setPoint2, selPoints, pickPoints, editSub, setEditSub, edges, setEdges, faces, setFaces, split, brush, addMode, setAddMode, superPick, setSuperPick, createNote, setCreateNote, mode, setMode, skeleton, edit, skeletonTab, setSkeletonTab, pose, setPose, resetPose, ik, ikOn, setIkChain, clearIk, toggleIk, createTool, createOpen, toggleCreate, chooseCreateTool, exitCreate, finishCreate, createOpts, setCreateOpt, ...display, picker, setPicker, openProject, bones: actionBones, protoCreate, newProto, scene, actions, policy, weight, bindPick: bind.on !== null, bindPickMode: bind.on, toggleBind: bind.toggle, toggleRelBind: bind.toggleRel, bindCancel: bind.cancel, onBindBone: bind.pickBone, onBindPart: bind.pickPart, draftDirty: mode === 'edit' && draft.dirty, draftHeld: draft.heldDirty, draftStatus: mode === 'edit' ? draft.status : undefined, commitDraft: () => { filletSessions.clear(); draft.commit(); }, cancelDraft: () => { filletSessions.clear(); draft.cancel(); }, filletSessions, undo: history.undo, undoStatus: history.status ?? undo.status, undoBusy: undo.busy, fieldOn, fieldR, setFieldOn, setFieldR, focus, focusLayer, nudge, liveEdit: objectLiveEditOf(pendingScene.current, draft.proto !== null && draft.dirty ? draft.proto : pendingScene.found?.proto, preview, actions), pull, togglePull, pullPart, pullMsg, redo: history.redo, canUndo: history.canUndo, canRedo: history.canRedo, refs, log, duplicateProto, renameProto, deleteProto, beginPose, pending, commitPending, cancelPending, beginPending, boneChain, addRoot: () => { void boneChain.addRoot().then((ok) => { if (ok) { filletSessions.clear(); draft.reset(); } }); } };
}
/** 台面状态这一包的形状（`paint-stage-props` 等纯拼装文件用它当参数类型）。 */
export type PaintState = ReturnType<typeof usePaintState>;
/**
 * 台面本体：把 `usePaintState` 那一包交给竖条 / 工具条 / 画布 / 坞 / 侧栏 / 路径面板。
 * 快捷键与按钮同源：Tab 对象↔编辑，Esc 逐级退，1 进编辑（draw 的 Tab / Esc / 1/2/3，见 draw-interact §10）。
 */
function PaintBody() {
  const paint = usePaintState();
  const rail = usePaintRail();
  // 2026-12-17：剪辑并入绘画台。'paint' = 原素材台面；'clip' = 剪辑区（一块空白画布 + 片段清单）。
  const [area, setArea] = useState<'paint' | 'clip'>('paint');
  // 剪辑区摄像机：世界矩形 + 选中 / 固定；初值读工程文件里记的 `camera`，老工程回退默认 400×300。
  const [camera, setCamera] = useState<ClipCamera>(() => cameraFromProject(paint.state.scene?.project));
  const [camSelected, setCamSelected] = useState(false);
  const [camFixed, setCamFixed] = useState(false);
  // 剪辑区底栏时间轴：高度可拖；默认由 CLIP_DOCK_INITIAL 打开，被 × 关掉后可从「视图」再勾回来。
  const [timelineH, setTimelineH] = useState(200);
  // 剪辑区回执不弹右下角 toast，全部收进「日志」坞（一拖一串回执，弹 toast 只是噪音）。
  const clipSay = useStatus();
  const lastClipSay = useRef<string | undefined>(undefined);
  useEffect(() => {
    setStatusToast(area !== 'clip');
    return () => setStatusToast(true);
  }, [area]);
  useEffect(() => {
    if (area !== 'clip' || clipSay === undefined || clipSay === lastClipSay.current) return;
    lastClipSay.current = clipSay;
    paint.log.push(clipSay);
  }, [clipSay, area, paint.log.push]);
  // 剪辑区「片段」副栏：当前段与时间轴同步；进入片段后副栏改为该片段的素材列表。
  const [currentClipId, setCurrentClipId] = useState<string | null>(null);
  const [enteredClipId, setEnteredClipId] = useState<string | null>(null);
  // 剪辑区：片段素材列表选中的实例 + fit 序号（点同一行也重新 fit）；实例属性坞随选中打开。
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // 顶栏「添加」面板的框选摆放态：值为已选素材原型名，null = 普通状态。
  const [pendingAdd, setPendingAdd] = useState<string | null>(null);
  // 顶栏「选择」工具：开启后画布可点选实例、拖 bbox 移动、拖四角等比缩放。
  const [clipSelect, setClipSelect] = useState(false);
  const instances = useInstanceEdit();
  const clips = paint.state.scene?.clips ?? [];
  const clipSpans = spansOf(clips);
  const lastSpan = clipSpans[clipSpans.length - 1];
  const clipTotal = lastSpan === undefined ? 0 : lastSpan.start + lastSpan.duration;
  const activeClipId = clips.some((clip) => clip.id === currentClipId) ? currentClipId : (clips[0]?.id ?? null);
  const activeEnteredId = enteredClipId !== null && clips.some((clip) => clip.id === enteredClipId) ? enteredClipId : null;
  const clipStage = useStage(paint.state.scene, paint.state.root);
  const activeClip = clips.find((clip) => clip.id === activeClipId) ?? null;
  // 播放时钟（旧剪辑页 useCanvasClock 的迁移）：播放中每帧走 live-t 旁路，暂停才回写 timelineStore.t。
  useClipPlayback(clipTotal);
  const playT = useSnap(timelineStore, (snapshot) => snapshot.t);
  // 选中的实例 / 块走会话 store 这一份：画布点选 ↔ 时间轴选块两处共用（块属于实例，两边同步）。
  const storeSelected = useSnap(timelineStore, (snapshot) => snapshot.selectedId);
  const storeBid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  // 播放头所在的段 = 当前段：拖播放头 / 跨段播放时，副栏、时间轴与画布跟着切换。
  useEffect(() => {
    if (clipSpans.length === 0) return;
    const span = clipSpans.find((item) => playT >= item.start && playT < item.start + item.duration) ?? lastSpan;
    if (span === undefined || span.id === activeClipId) return;
    setCurrentClipId(span.id);
    setEnteredClipId((prev) => (prev === null ? null : span.id));
  }, [playT, clipTotal, activeClipId]);
  const clipStartOf = (id: string): number => clipSpans.find((span) => span.id === id)?.start ?? 0;
  // 字幕写盘（「添加」坞的 文字 类型）：加完自动选中块并把播放头落到块中间（useSubEdit 的内建行为）。
  const subs = useSubEdit(activeClip === null ? 0 : clipStartOf(activeClip.id));
  useEffect(() => {
    setSelectedInstanceId(null);
    setPendingAdd(null);
  }, [activeClipId]);
  // 时间轴 / 别处改了会话选中（例如选了行为块会同步选中它的实例）：画布选中跟着换。
  useEffect(() => {
    if (storeSelected === selectedInstanceId) return;
    setSelectedInstanceId(storeSelected);
  }, [storeSelected]);
  // 2026-12-18 存在语义：画布点选一个实例 = 选中它的存在块（appear 就是存在，不是一次淡入），
  // 播放头落到出生端；动作段只是存在内部的细节。carry 进来且本段没有存在块时退回最早的动作块。
  const blockToFocus = (id: string, _local: number): { readonly bid: string; readonly at: number } | null => {
    if (activeClip === null) return null;
    const own = activeClip.behaviors.filter((item) => item.id === id);
    if (own.length === 0) return null;
    const appear = own.find((item) => item.action === 'appear');
    if (appear !== undefined) return { bid: appear.bid, at: appear.at };
    const pool = own.slice().sort((a, b) => a.at - b.at || (a.bid < b.bid ? -1 : 1));
    return pool[0] ?? null;
  };
  const focusInstance = (id: string | null, fit: boolean): void => {
    if (id === null) {
      setSelectedInstanceId(null);
      dispatchSession({ k: 'select.clear' });
      return;
    }
    setSelectedInstanceId(id);
    dispatchSession({ k: 'select', id });
    if (fit) setFocusTick((tick) => tick + 1);
    if (activeClip !== null) {
      const start = clipStartOf(activeClip.id);
      const block = blockToFocus(id, timelineStore.get().t - start);
      if (block !== null) {
        dispatchSession({ k: 'select.bid', bid: block.bid });
        dispatchSession({ k: 'seek', t: start + block.at });
      }
    }
    clipDocks.open('instance');
  };
  const selectInstance = (id: string): void => focusInstance(id, true);
  const clearInstance = (): void => {
    setSelectedInstanceId(null);
    dispatchSession({ k: 'select.clear' });
  };
  // 画布点选：选中实例 + 同步选中它此刻对应的行为块（盖住播放头的块；没有就取最近的前一块 / 最早一块），
  // 并把播放头固定到这块的开始端（不 fit 视角，只归位时间轴）。
  const pickInstanceOnCanvas = (id: string | null): void => focusInstance(id, false);
  const transformInstanceOnCanvas = async (id: string, next: InstanceDraft): Promise<boolean> => {
    if (activeClipId === null) return false;
    return await instances.transform(activeClipId, id, next);
  };
  const toggleClipSelect = (): void => {
    setPendingAdd(null);
    setClipSelect((prev) => (pendingAdd !== null ? true : !prev));
  };
  const pickClip = (id: string | null) => {
    setCurrentClipId(id);
    setEnteredClipId((prev) => (prev === null ? null : id));
    // 选片段同时把播放头落到这一段开头（旧剪辑页 ClipBar 口径）：画布立刻显示这一段的帧。
    if (id !== null) dispatchSession({ k: 'seek', t: clipStartOf(id) });
  };
  const enterClip = (id: string) => {
    setCurrentClipId(id);
    setEnteredClipId(id);
    dispatchSession({ k: 'seek', t: clipStartOf(id) });
  };
  const exitClip = () => setEnteredClipId(null);
  // 坞列贴着工具条的真实下沿（折行时跟着往下让），见 hooks/useDocksTop.ts。
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useDocksTop(wrapRef);
  // 坞的"智能"两条：注册表（谁能开、同组互斥）+ 事件（选了谁就把哪张顶上来）。
  // 照 draw 的 dockRegistry / modes.js，见 docks/dock-layout.ts 与 docks/dock-events.ts。
  const docks = useDockLayout();
  // 剪辑区自己的坞列：默认「显示 / 视图」；摄像机属性面板由工具条按钮打开，日志 / 摄像机也能从「视图」菜单勾。
  const clipDocks = useDockLayout(CLIP_DOCK_INITIAL);
  // 选中行为块时把「实例属性」坞顶上来（检查器里显示这块的参数）。
  useEffect(() => {
    if (area === 'clip' && storeBid !== null) clipDocks.open('instance');
  }, [storeBid, area]);
  const clipAssetKinds = clipProtoKinds(activeClip);
  const clipPrototypes = paint.state.scene?.prototypes ?? [];
  // 添加新实例：给定目标世界框（默认画幅或拖出的虚线框），按 bbox contain 摆放；
  // 不移动摄像机 / 编辑视角，添加后只选中它并打开实例属性。
  const addInstanceIn = async (kind: string, target: Box, marginRatio: number): Promise<boolean> => {
    if (activeClipId === null || activeClip === null) return false;
    const proto = clipPrototypes.find((item) => item.kind === kind);
    if (proto === undefined) return false;
    const place = placementFor(proto, target, marginRatio);
    const id = freshId(activeClip, kind);
    const ok = await instances.create(activeClipId, {
      id,
      proto: kind,
      x: place.x,
      y: place.y,
      at: 0,
      ...(place.scale === undefined ? {} : { scale: place.scale }),
    });
    if (!ok) return false;
    setSelectedInstanceId(id);
    clipDocks.open('instance');
    return true;
  };
  const addAtCenter = (kind: string): void => {
    const frame: Box = { x: camera.x, y: camera.y, w: camera.w, h: camera.h };
    void addInstanceIn(kind, frame, 0.06);
  };
  // 「添加」坞 · 文字：在当前播放头加一句字幕（落在本段内时刻），选中它并打开「实例属性」写字幕面板。
  const addTextAtPlayhead = (): void => {
    if (activeClip === null) return;
    const local = Math.min(Math.max(timelineStore.get().t - clipStartOf(activeClip.id), 0), activeClip.duration);
    void subs.add(activeClip.id, { at: local });
    clipDocks.open('instance');
  };
  const pickBBox = (box: Box): void => {
    const kind = pendingAdd;
    if (kind === null) return;
    void addInstanceIn(kind, box, 0).then((ok) => {
      if (ok) setPendingAdd(null);
    });
  };
  useEffect(() => {
    if (pendingAdd === null) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPendingAdd(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [pendingAdd]);
  const clipCamOn = clipDocks.openIds.includes('camera');
  const clipAddOn = clipDocks.isOpen('add');
  const camOpenRef = useRef(false);
  useEffect(() => {
    if (clipCamOn && !camOpenRef.current) setCamSelected(true);
    if (!clipCamOn) {
      setCamSelected(false);
      setCamFixed(false);
    }
    camOpenRef.current = clipCamOn;
  }, [clipCamOn]);
  const setCameraWidth = (value: number): void => {
    const w = Math.max(1, value);
    const next = { ...camera, x: camera.x - (w - camera.w) / 2, w };
    setCamera(next);
    void commitClipCamera(next);
  };
  const setCameraHeight = (value: number): void => {
    const h = Math.max(1, value);
    const next = { ...camera, y: camera.y - (h - camera.h) / 2, h };
    setCamera(next);
    void commitClipCamera(next);
  };
  const toggleCameraFixed = (): void => {
    const next = !camFixed;
    setCamFixed(next);
    if (next) setCamSelected(true);
  };
  useDockEvents(docks, {
    mode: paint.mode,
    editSub: paint.editSub,
    skeletonTab: paint.skeletonTab,
    part: paint.part,
    point: paint.point,
    edgeCount: paint.edges.length,
    faceCount: paint.faces.length,
    partCount: paint.selParts.length,
    boneCount: paint.selBones.length,
    fieldOn: paint.fieldOn,
    createOpen: paint.createOpen,
    createTool: paint.createTool,
    createPending: paint.pending !== null,
    // 手绘坞：编辑态要求"选中有落点的部件"且笔/橡皮开着；对象态只要笔开着（画完新建一件）。
    // 原来这里比的是 `createTool === 'brush'`——`PaintCreateTool` 里没有 'brush'，那个比较恒 false，
    // 笔刷坞在编辑态其实一直没被这条打开过。
    brushOn: paint.brush !== undefined && (paint.mode !== 'edit' || paint.part !== null) && (paint.brush.active || paint.brush.eraseActive),
    weightOn: paint.weight.active,
  });
  const { view, setView, open, setOpen, bone, part, setPart, selParts, selBones, layer, mode, setMode, skeleton, edit, editSub, setEditSub, fit, newProto, scene, policy, bindPick, superPick, draftStatus, draftDirty, commitDraft, cancelDraft, addMode, undo, undoStatus, undoBusy, pending, boneChain, pull, pullMsg } = paint;
  const { current, total } = scene;
  // M3-10 日志：状态栏每出一条新话就记一条（失败句自动带 bad 标记，这里只递文案）。
  const statusText = draftStatus ?? (boneChain.count > 0 ? `骨链：${boneChain.count} 点 · 未保存（完成才写盘）` : pending !== null ? `已生成「${pending.part.name ?? pending.id}」 · 未保存（完成才写盘）` : draftDirty ? '编辑中 · 未保存（点「完成」才写盘）' : (undoStatus ?? pullMsg ?? paint.createNote ?? statusOf(paint)));
  const pushLog = paint.log.push;
  // 写盘那句话在 `useBoneEdit` 里更细（"已删部件 board"），状态栏只显示兜底文案；
  // 两处都递进来，日志才看得出"这一步到底写了什么"。
  const detail = paint.bones.status;
  useEffect(() => { pushLog(statusText); }, [statusText, pushLog]);
  useEffect(() => { if (detail !== undefined) pushLog(detail); }, [detail, pushLog]);
  // 实测控制面（dev only）：`window.PAINTLAB`。脚本按 id 选中、按规格创建，不点 UI、不算像素。
  // 每次渲染重挂一遍——里面的闭包必须拿到最新的 setPart / pending，不能是首帧那份。
  useEffect(() => {
    const found = scene.found;
    const partsOf = (): readonly PaintLabPart[] => {
      if (found === null || found.proto.engine !== 'fig') return [];
      const figProto = found.proto;
      return figProto.parts.map((item) => {
        // 点 / 面 / 线在 `paint` 里（shape 的几何面：points / faces / wires），不在部件的静态类型上
        const geo = item.paint as unknown as {
          readonly points?: readonly unknown[];
          readonly faces?: readonly unknown[];
          readonly wires?: readonly unknown[];
        };
        const corners = cornersOf(item, IDENTITY_FRAME, figProto.unit ?? 1);
        const worldCorners = corners.map(([x, y]) => ({ x, y }));
        const worldCenter = worldCorners.length === 0
          ? { x: item.box.x + item.box.w / 2, y: item.box.y + item.box.h / 2 }
          : {
              x: worldCorners.reduce((sum, point) => sum + point.x, 0) / worldCorners.length,
              y: worldCorners.reduce((sum, point) => sum + point.y, 0) / worldCorners.length,
            };
        const worldBox = worldCorners.length === 0
          ? { x: item.box.x, y: item.box.y, w: item.box.w, h: item.box.h }
          : {
              x: Math.min(...worldCorners.map((point) => point.x)),
              y: Math.min(...worldCorners.map((point) => point.y)),
              w: Math.max(...worldCorners.map((point) => point.x)) - Math.min(...worldCorners.map((point) => point.x)),
              h: Math.max(...worldCorners.map((point) => point.y)) - Math.min(...worldCorners.map((point) => point.y)),
            };
        const bindList: string[] = [];
        if (item.bone !== undefined) bindList.push(item.bone);
        for (const id of item.binds ?? []) {
          if (!bindList.includes(id)) bindList.push(id);
        }
        return {
          id: item.id,
          name: item.name ?? null,
          type: item.paint.type,
          box: item.box,
          worldCenter,
          worldBox,
          worldCorners,
          points: geo.points?.length ?? 0,
          faces: geo.faces?.length ?? 0,
          wires: geo.wires?.length ?? 0,
          bound: bindList.length > 0,
          bone: item.bone ?? null,
          binds: bindList,
          selected: item.id === part,
        };
      });
    };
    const bonesOf = (): readonly PaintLabBone[] => {
      if (found === null || found.proto.engine !== 'fig') return [];
      const figProto = found.proto;
      const sticks = boneSticksOf(figProto, {});
      const byId = new Map(sticks.map((stick) => [stick.id, stick]));
      return figProto.bones.map((item) => {
        const stick = byId.get(item.id);
        return {
          id: item.id,
          parent: item.parent ?? null,
          x: item.x,
          y: item.y,
          ang: item.ang,
          len: item.len,
          x1: stick?.x1 ?? 0,
          y1: stick?.y1 ?? 0,
          x2: stick?.x2 ?? 0,
          y2: stick?.y2 ?? 0,
        };
      });
    };
    /** 按规格造一个待定实例并挂上创建会话（`create` 与 `spawn` 共用；与 UI 拖框同一条 `partFrom*`）。 */
    const makePending = (kind: 'rect' | 'circle' | 'line' | 'poly', pts: readonly (readonly [number, number])[]): string | null => {
      const opts = paint.createOpts[kind] ?? {};
      const made = kind === 'rect' || kind === 'circle'
        ? partFromDrag(kind, pts[0] ?? [0, 0], pts[1] ?? [0, 0], opts)
        : partFromPoints(kind, pts, opts);
      if (made === null) return null;
      const source = kind === 'rect' || kind === 'circle'
        ? { tool: kind, a: pts[0] ?? [0, 0], b: pts[1] ?? [0, 0] } as const
        : { tool: kind, points: pts } as const;
      // 走 UI 同一条口径：选了类型（创建开着）+ 待定件挂上，坞里的选项 / 完成 / 取消才是对的
      paint.chooseCreateTool(kind);
      return paint.beginPending(made, null, source);
    };
    exposePaintLab({
      state: () => ({
        proto: scene.current,
        kind: scene.found?.proto.kind ?? null,
        mode,
        editSub,
        part,
        selParts,
        bone,
        bonesVisible: paint.bonesVisible,
        createOpen: paint.createOpen,
        createTool: paint.createTool,
        pending: pending === null ? null : pending.id,
        boneChain: boneChain.count,
        solid: paint.show.solid,
        docks: [...docks.openIds],
        layer,
        point: paint.point,
        weightActive: paint.weight.active,
      }),
      editView: () => readEditView(),
      parts: partsOf,
      select: (partId) => {
        if (partId === null) {
          paint.clearSelection();
          return true;
        }
        const exists = partsOf().some((item) => item.id === partId);
        if (!exists) return false;
        paint.setPart(partId);
        return true;
      },
      selectBone: (boneId) => {
        if (boneId === null) {
          paint.clearSelection();
          return true;
        }
        paint.setBone(boneId);
        return true;
      },
      mode: (next) => {
        setMode(next);
        return next;
      },
      create: (kind, pts) => makePending(kind, pts),
      commit: () => paint.finishCreate(),
      newProto: () => paint.newProto(),
      open: (kind) => {
        if (!(paint.state.scene?.prototypes ?? []).some((item) => item.kind === kind)) return false;
        paint.setKind(kind);
        paint.clearSelection();
        paint.setMode('object');
        return true;
      },
      bones: bonesOf,
      editBone: async (change) => {
        if (scene.current === null) return { ok: false, bone: null };
        const result = await paint.bones.editResult(scene.current, change);
        return { ok: result.ok, bone: result.bone ?? null };
      },
      addRoot: async () => {
        if (scene.current === null) return null;
        const result = await paint.bones.editResult(scene.current, { k: 'root' });
        return result.ok ? result.bone : null;
      },
      addChild: async (parentId, len) => {
        if (scene.current === null) return null;
        const result = await paint.bones.editResult(scene.current, { k: 'add', parent: parentId, ...(len === undefined ? {} : { len }) });
        return result.ok ? result.bone : null;
      },
      createToggle: () => { paint.toggleCreate(); },
      createPick: (kind) => { paint.chooseCreateTool(kind); },
      cancel: () => paint.cancelPending(),
      remove: (partId) => paint.actions.onDeletePart(partId).then((ok) => { if (ok && part === partId) paint.setPart(null); return ok; }),
      options: (kind, next) => paint.setCreateOpt(kind, next),
      dock: (id, open) => { if (open) docks.open(id); else docks.close(id); },
      fitView: () => paint.fit(),
      solid: (on) => paint.setShow((prev) => ({ ...prev, solid: on })),
      sub: (next) => {
        paint.setEditSub(next);
        return next;
      },
      edges: (list) => { paint.setEdges(list ?? []); },
      subdivide: (n = 4) => {
        if (paint.part === null || paint.edges.length === 0) return;
        paint.actions.onSubdivide(paint.part, paint.edges, n);
      },
      setPoints: (partId, points) => { paint.actions.onPoints(partId, points); },
      setBox: (partId, box) => paint.actions.onBoxes([{ id: partId, box }]),
      // dev-only 透传：实例属性坞的字段动作，与坞里的回调同一条链，不加旁路、不改业务行为。
      rename: (partId, name) => { paint.actions.onRename(partId, name); },
      style: (partId, style) => { paint.actions.onStyle(partId, style); },
      alphaPreview: (partId, alpha) => { paint.liveEdit.onPartAlpha(partId, alpha); },
      alphaCommit: (partId, alpha) => { paint.liveEdit.onPartAlphaCommit(partId, alpha); },
      tensionPreview: (partId, tension) => { paint.liveEdit.onStylePreview(partId, { tension }); },
      tensionCommit: (partId, tension) => { paint.liveEdit.onStyleCommit(partId, { tension }); },
      bind: async (partId, boneId) => {
        if (scene.current === null) return false;
        const result = await paint.bones.editResult(scene.current, { k: 'bone', part: partId, bone: boneId });
        return result.ok;
      },
      unbind: async (partId) => {
        if (scene.current === null) return false;
        const result = await paint.bones.editResult(scene.current, { k: 'bone', part: partId, bone: null });
        return result.ok;
      },
      undo: () => paint.undo(),
      redo: () => paint.redo(),
      commitEdit: () => paint.commitDraft(),
      cancelEdit: () => paint.cancelDraft(),
      weightToggle: () => paint.weight.toggle(),
    });
  });
  return (
    <div
      ref={wrapRef}
      className="wrap studio"
      data-testid="paint-shell"
      data-state="ready"
      data-kind={current ?? ''}
      data-bone={bone ?? ''}
      data-part={part ?? ''}
      data-mode={mode}
      data-area={area}
      style={{ '--paint-timeline-h': `${area === 'clip' && clipDocks.isOpen('timeline') ? timelineH : 0}px` } as CSSProperties}
      data-side={open ? view : 'closed'}
      data-tree={open ? 'on' : 'off'}
    >
      {/* 布局照搬 draw：.leftdock（rail + 左侧副栏）| main（画布 + 浮动工具条）| .docks（右侧坞列）。
          不用 grid，宽度全交给 draw 的 CSS。
          两块侧栏各自能收：主侧栏 `.rail-mini`（52px 图标条）、副侧栏 `.panel-closed`
          （滑到 rail 底下、让出 292px 给画布）——这两个 class 都是 draw 的，样式一行没改。 */}
      <div className={`leftdock${rail.mini ? ' rail-mini' : ''}${open ? '' : ' panel-closed'}`} data-rail={rail.mini ? 'mini' : 'full'}>
        <PaintRail
          open={open}
          view={view}
          area={area}
          count={total}
          mini={rail.mini}
          onView={(next) => {
            if (next === 'clips') {
              setArea('clip');
              setView('clips');
              setOpen(true);
              setEnteredClipId(null);
              return;
            }
            // 离开剪辑区先停下播放：回来时不会带着后台时钟跑。
            dispatchSession({ k: 'pause' });
            setArea('paint');
            setView(next);
            setOpen(true);
          }}
          onToggleRail={rail.toggleMini}
          onClip={() => {
            // 不再跳旧剪辑页 URL：就在绘画台里切出一块空白画布。
            setArea('clip');
            setOpen(false);
          }}
          onClips={() => {
            setArea('clip');
            setView('clips');
            setOpen(true);
            setEnteredClipId(null);
          }}
          onNewProject={() => paint.setPicker('new')}
          onOpenProject={() => paint.setPicker('open')}
        />
        <PaintLayoutChrome />
        <PaintSideBlock
          paint={paint}
          currentClipId={activeClipId}
          enteredClipId={activeEnteredId}
          onPickClip={pickClip}
          onEnterClip={enterClip}
          onExitClip={exitClip}
          selectedInstanceId={selectedInstanceId}
          onSelectInstance={selectInstance}
          onClearInstance={clearInstance}
        />
      </div>
      <main id="cvBox" data-area={area}>
        {area === 'paint' ? (
          <>
            <PaintToolbar
          dockMenu={
            <DockMenu
              layout={docks}
              state={{
                mode,
                editSub,
                skeletonTab: paint.skeletonTab,
                part,
                paintPart: isPaintPart(scene.found, part),
                selParts: selParts.length,
                selBones: selBones.length,
                hasPending: pending !== null,
              }}
              onClosed={(id) => {
                // 关面板 = 退工具（draw closeDock 的联动，见 docks/dock-close.ts；坞头 × 同一条）
                offToolsOnClose(paint, id);
              }}
            />
          }
          skeleton={skeleton}
          edit={edit}
          createTool={paint.createTool}
          createOn={paint.createOpen}
          onCreate={() => {
            paint.brush.exit();
            paint.toggleCreate();
          }}
          onSelect={() => {
            // 手绘和选择互斥：离开手绘时自动保存本批笔迹，之后可用橡皮继续擦。
            paint.brush.exit();
            if (paint.createOpen || paint.createTool !== null) paint.exitCreate();
            if (paint.fieldOn) paint.setFieldOn(false);
            if (paint.bindPick) paint.toggleBind();
          }}
          fieldOn={paint.fieldOn}
          onField={() => {
            // 守卫：编辑态点 / 线 / 面都允许切引力场；离开编辑或进骨架由迁移表 cancel-field 统一收尾。
            if (paint.edit && paint.editSub !== 'bone') {
              paint.brush.exit();
              paint.setFieldOn(!paint.fieldOn);
            }
          }}
          weight={paint.weight}
          brushOn={paint.brush.active || paint.brush.eraseActive}
          brushTarget={paint.brush.dock.target}
          onBrush={() => paint.brush.dock.toggle()}
          skeletonTab={paint.skeletonTab}
          onSkeletonTab={paint.setSkeletonTab}
          current={current}
          part={part}
          selected={selParts.length + selBones.length}
          editSub={editSub}
          onSub={setEditSub}
          onSkeleton={(next) => {
            paint.brush.exit();
            setMode(next ? 'skeleton' : 'object');
          }}
          onEdit={(next) => {
            paint.brush.exit();
            setMode(next ? 'edit' : 'object');
          }}
          editAction={policy.actions.enterEdit}
          onFit={fit}
          bindPick={bindPick}
          bindAction={policy.actions.bind}
          onBind={() => {
            paint.brush.exit();
            paint.toggleBind();
          }}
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
            <PaintStatusBar hint={hintOf(mode, editSub, addMode, bindPick, superPick, pull !== null, paint.bindPickMode)} status={statusText} />
          </>
        ) : (
          /* 剪辑区：先只给一块空白画布；右上角挂和素材台面同款「视图」按钮，右坞先挂第一张「显示 / 视图」。 */
          <>
            <div className="clip-blank-canvas" data-testid="clip-blank-canvas" aria-label="剪辑区空白画布">
              <ClipCanvas
                show={paint.show}
                stage={clipStage}
                clipId={activeClipId}
                selectedInstanceId={selectedInstanceId}
                focusTick={focusTick}
                cameraOn={clipCamOn}
                camera={camera}
                cameraSelected={camSelected}
                cameraFixed={camFixed}
                onCameraSelect={setCamSelected}
                onCameraChange={setCamera}
                onCameraCommit={(next) => {
                  setCamera(next);
                  void commitClipCamera(next);
                }}
                bboxMode={pendingAdd !== null}
                onBBoxPick={pickBBox}
                selectMode={clipSelect}
                onPickInstance={pickInstanceOnCanvas}
                onTransformInstance={transformInstanceOnCanvas}
              />
              {pendingAdd === null ? null : (
                <div className="clip-bbox-hint" data-testid="clip-bbox-hint">
                  框选添加 {pendingAdd}：在画布左键拖出虚线框，素材 bbox 按比例贴合框内（Esc 取消）
                </div>
              )}
            </div>
            <div className="tools" data-testid="clip-toolbar">
              <ClipPlayBar />
              <div className="tgroup">
                <button
                  type="button"
                  className={`brush${clipSelect ? ' on' : ''}`}
                  data-testid="clip-select"
                  data-on={clipSelect ? '1' : '0'}
                  aria-pressed={clipSelect}
                  title={clipSelect ? '选择：拖实例移动，拖四角等比缩放，拖顶部圆柄旋转（再点切回平移）' : '选择：点选实例，拖 bbox 移动 / 四角缩放 / 顶部圆柄旋转'}
                  onClick={toggleClipSelect}
                >
                  选择
                </button>
                <button
                  type="button"
                  className={`brush${clipAddOn || pendingAdd !== null ? ' on' : ''}`}
                  data-testid="clip-add"
                  data-on={clipAddOn || pendingAdd !== null ? '1' : '0'}
                  aria-pressed={clipAddOn}
                  title="添加：打开「添加」坞（素材 / 文字）"
                  onClick={() => {
                    if (clipAddOn && pendingAdd !== null) setPendingAdd(null);
                    clipDocks.toggle('add');
                  }}
                >
                  添加
                </button>
                <button
                  type="button"
                  className={`brush${clipCamOn ? ' on' : ''}`}
                  data-testid="clip-camera"
                  data-on={clipCamOn ? '1' : '0'}
                  aria-pressed={clipCamOn}
                  title="摄像机：打开摄像机属性面板"
                  onClick={() => {
                    if (!clipCamOn) setCamSelected(true);
                    clipDocks.toggle('camera');
                  }}
                >
                  摄像机
                </button>
                <DockMenu
                  layout={clipDocks}
                  state={{
                    mode,
                    editSub,
                    skeletonTab: paint.skeletonTab,
                    part,
                    paintPart: isPaintPart(scene.found, part),
                    selParts: selParts.length,
                    selBones: selBones.length,
                    hasPending: pending !== null,
                    clip: true,
                  }}
                  items={CLIP_DOCK_MENU}
                />
              </div>
            </div>
            {clipDocks.isOpen('timeline') ? (
              <DockGateContext.Provider value={{ isOpen: clipDocks.isOpen, toggle: clipDocks.toggle, close: clipDocks.close }}>
                <ClipTimeline
                  height={timelineH}
                  onHeight={setTimelineH}
                  clipId={activeClipId}
                  onPickClip={(id) => {
                    pickClip(id);
                    if (id !== null) clipDocks.open('clip-info');
                  }}
                  instanceId={selectedInstanceId}
                />
              </DockGateContext.Provider>
            ) : null}
          </>
        )}
      </main>
      {area === 'paint' ? (
        <PaintRight paint={paint} docks={docks} />
      ) : (
        <ClipRight
          paint={paint}
          docks={clipDocks}
          camera={camera}
          camFixed={camFixed}
          onCameraWidth={setCameraWidth}
          onCameraHeight={setCameraHeight}
          onToggleFixed={toggleCameraFixed}
          clip={activeClip}
          stage={clipStage}
          instanceId={selectedInstanceId}
          onClearInstance={clearInstance}
          add={{
            assets: clipAssetKinds,
            busy: instances.busy,
            armed: pendingAdd !== null,
            onAddCenter: addAtCenter,
            onArmBBox: setPendingAdd,
            onAddText: addTextAtPlayhead,
          }}
        />
      )}
      <PageOverlays />
    </div>
  );
}

/** 画布这一块：props 的拼装搬到 `paint-stage-props.ts`，这里只负责挂上去。 */
function PaintStageBlock({ paint }: { readonly paint: PaintState }) {
  return <PaintStage {...stagePropsOf(paint)} pullMode={paint.pull !== null} onPullPart={paint.pullPart} />;
}

/** 剪辑区右坞：摄像机属性、日志、「显示 / 视图」都走同一套坞显隐注册表。 */
function ClipRight({
  paint,
  docks,
  camera,
  camFixed,
  onCameraWidth,
  onCameraHeight,
  onToggleFixed,
  clip,
  stage,
  instanceId,
  onClearInstance,
  add,
}: {
  readonly paint: PaintState;
  readonly docks: PaintDockLayout;
  readonly camera: ClipCamera;
  readonly camFixed: boolean;
  readonly onCameraWidth: (value: number) => void;
  readonly onCameraHeight: (value: number) => void;
  readonly onToggleFixed: () => void;
  readonly clip: Clip | null;
  readonly stage: Stage | null;
  readonly instanceId: string | null;
  readonly onClearInstance: () => void;
  readonly add: ClipAddDockProps;
}) {
  const show = paint.show;
  const gate: DockGate = {
    isOpen: docks.isOpen,
    toggle: docks.toggle,
    close: docks.close,
  };
  return (
    <DockGateContext.Provider value={gate}>
      <aside className="docks" data-testid="clip-dock" data-open-count={docks.openIds.length}>
        <ClipAddDock key={clip?.id ?? 'none'} {...add} />
        <ClipInfoDock clip={clip} />
        <ClipInstanceDock clip={clip} stage={stage} instanceId={instanceId} onClearInstance={onClearInstance} />
        <ClipPoseDock clip={clip} instanceId={instanceId} stage={stage} />
        <CameraDock
          camera={camera}
          fixed={camFixed}
          onWidth={onCameraWidth}
          onHeight={onCameraHeight}
          onToggleFixed={onToggleFixed}
        />
        <PaintLogDock entries={paint.log.entries} />
        <ViewDock show={show} onShow={paint.setShow} edit={false} camera />
      </aside>
    </DockGateContext.Provider>
  );
}

/** 右侧三块（坞 / 侧栏 / 路径面板）。
 *
 * P2：坞的 40 多条 props → `docks/paint-right-props.tsx` 的 `docksPropsOf()`，
 * 侧栏 → `docks/PaintSideBlock.tsx`。这里只剩"挂三块"。 */
function PaintRight({ paint, docks }: { readonly paint: PaintState; readonly docks: PaintDockLayout }) {
  const { picker, setPicker, openProject } = paint;
  return (
    <>
      <PaintDocks {...docksPropsOf(paint, docks)} onCloseDock={(id) => offToolsOnClose(paint, id)} />
      {picker === null ? null : (
        <PaintPicker mode={picker} root={paint.state.root} onDone={openProject} onClose={() => setPicker(null)} />
      )}
    </>
  );
}
