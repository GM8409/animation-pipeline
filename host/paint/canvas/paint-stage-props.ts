// 绘画台画布那一段的 props（从 `PaintShell.tsx` 抽出来只为压 400 行硬线）。
// 只做"取数与回调拼装"，不持状态；`PaintStageBlock` 拿它整包展开给 `<PaintStage>`。
import type { ComponentProps } from 'react';
import { PaintStage } from '../PaintChrome.tsx';
import type { PaintState } from '../PaintShell.tsx';
import { brushStageProps } from '../hooks/paint-brush-session.ts';
import { fieldStageProps } from './paint-field-props.ts';
import { nextEdges, nextFaces, pointCountOf } from '../ops/paint-mutations.ts';
import { isPaintPart } from './paint-scene.ts';

export function stagePropsOf(paint: PaintState): ComponentProps<typeof PaintStage> {
  const { found, width, height, tree } = paint.scene;
  const { bone, part, selParts, selBones, pickParts, clearSelection, skeleton, edit, editSub, skeletonTab, pose, setPose, ik, ikOn, bindPick, superPick, createTool, createOpts, show, fitKey, focus, setBone, setPart, setPoint, setPoint2, setEdges, setFaces, addMode, setAddMode, point, point2, edges, faces, actions, beginPending, boneChain, weight, brush, split, toggleBind, setSuperPick } = paint;
  return {
    found,
    width,
    height,
    bone,
    selBones,
    part,
    parts: selParts,
    onPickParts: pickParts,
    skeleton,
    edit,
    editSub,
    skeletonTab,
    weight,
    tree,
    pose,
    ik,
    ikOn,
    bindPick,
    superPick,
    onSuperPick: (next) => {
      // 超级选择和绑定拾取互斥：进超级选择先把绑定拾取收掉。
      if (next && bindPick) toggleBind();
      setSuperPick(next);
    },
    onBindPart: paint.bindPart,
    addMode,
    point,
    point2,
    edges,
    faces,
    createTool,
    createOpts: createTool === null ? {} : createOpts[createTool],
    showGrid: show.grid,
    showAxes: show.axes,
    step: paint.nudge.step,
    scaleRef: paint.nudge.scaleRef,
    onStep: paint.nudge.setStep,
    refs: paint.refs,
    fitKey,
    focus,
    finishKey: boneChain.finishKey,
    cancelKey: boneChain.cancelKey,
    onPick: setBone,
    onPickPart: setPart,
    onAng: actions.onAng,
    onPose: (_boneId, next) => setPose(next),
    onPoseBegin: paint.beginPose,
    onBox: actions.onBox,
    onBoxes: actions.onBoxes,
    onRotates: actions.onRotates,
    onScales: actions.onScales,
    onRigs: actions.onRigs,
    onDraftPart: beginPending,
    onDraftBone: boneChain.draft,
    onBoneDraft: boneChain.onCount,
    onPickPoint: setPoint,
    onPickSecond: (index) => setPoint2(index),
    onAddPoint: (partId, next) => { actions.onAddPoint(partId, next); setPoint(pointCountOf(found, partId)); setAddMode(null); },
    onPickEdge: (edge, additive) => setEdges((prev) => nextEdges(prev, edge, additive)),
    onPickFace: (hit, additive) => setFaces((prev) => nextFaces(prev, hit, additive)),
    ...brushStageProps(brush),
    ...fieldStageProps(paint, part, isPaintPart(found, part)),
    facePick: split.facePick,
    onPickFaceSplit: (id, face) => {
      split.stop();
      void actions.onSplitFace(id, [face]).then((ids) => { const next = ids[0]; if (next !== undefined) { setPart(next); setFaces([]); } });
    },
    onPoints: actions.onPoints,
    onInsertPoint: (partId, a, b, at) => { actions.onInsertPoint(partId, a, b, at); setPoint(a + 1); },
    onReorder: actions.onReorder,
    onDuplicate: actions.onDuplicate,
    onDeleteSelected: () => { void actions.onDeleteSelection(selParts, selBones).then((ok) => { if (ok) clearSelection(); }); },
  };
}
