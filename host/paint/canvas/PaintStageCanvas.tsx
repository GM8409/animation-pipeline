// 画布本体（P2：从 `PaintStage.tsx` 切出）。这里只做一件事：把 `PaintStageProps` 的字段
// **显式**摊到 `<PaintCanvas>` 上——不用 `<PaintCanvas {...props} />` 是因为两边名字并不一一对应
// （`refs`→`refView`、`skeleton/edit/editSub`→`showBones/boneEdit/poseMode`），展开会把
// "画布能看到哪些状态"藏进隐式约定里。
import { PaintCanvas } from './PaintCanvas.tsx';
import type { PaintStageProps } from './paint-stage-model.ts';

/** 四个"由三态推出来"的开关：骨架态 / 编辑态 / 对象态各显示什么，只算一次。 */
function flagsOf(props: PaintStageProps) {
  const boneEdit = props.edit === true && props.editSub === 'bone';
  const objectMode = !props.skeleton && props.edit !== true;
  return {
    boneEdit,
    objectMode,
    showBones: props.skeleton || boneEdit || props.bindPick === true || objectMode,
    poseMode: props.skeleton && (props.skeletonTab ?? 'pose') === 'pose',
  };
}

/** 参考图：`PaintRefHandle` 的散字段收成画布要的那一个对象。 */
function refViewOf(refs: PaintStageProps['refs']) {
  if (refs === null || refs === undefined) return null;
  return {
    ref: refs.ref,
    img: refs.img,
    w: refs.natural.w,
    h: refs.natural.h,
    show: refs.show,
    alpha: refs.alpha,
    cal: refs.cal,
    onCalAt: refs.calAt,
  };
}

export function PaintStageCanvas(props: PaintStageProps) {
  const { found } = props;
  // code 素材由 `PaintStage` 挡在前面，这里再收窄一次是给类型看：画布只认 fig。
  if (found === null || found.proto.engine !== 'fig') return null;
  const flags = flagsOf(props);
  return (
    <PaintCanvas
      key={found.proto.kind}
      proto={found.proto}
      width={props.width}
      height={props.height}
      scaleRef={props.scaleRef}
      bone={props.bone}
      selBones={props.selBones ?? []}
      part={props.part}
      parts={props.parts ?? []}
      showBones={flags.showBones}
      boneEdit={flags.boneEdit}
      weight={props.weight ?? null}
      tree={props.tree ?? []}
      poseMode={flags.poseMode}
      pose={props.pose ?? {}}
      ik={props.ik ?? null}
      ikOn={props.ikOn ?? true}
      bindPick={props.bindPick ?? false}
      superPick={props.superPick ?? false}
      onSuperPick={props.onSuperPick ?? (() => undefined)}
      pullMode={props.pullMode ?? false}
      onPullPart={props.onPullPart ?? (() => undefined)}
      onBindPart={props.onBindPart}
      edit={props.edit ?? false}
      editSub={props.editSub ?? 'point'}
      addMode={props.addMode ?? null}
      point={props.point ?? null}
      point2={props.point2 ?? null}
      edges={props.edges ?? null}
      faces={props.faces ?? []}
      createTool={props.createTool}
      createOpts={props.createOpts ?? {}}
      showGrid={props.showGrid ?? true}
      showAxes={props.showAxes ?? true}
      fitKey={props.fitKey ?? 0}
      focus={props.focus ?? null}
      finishKey={props.finishKey ?? 0}
      cancelKey={props.cancelKey ?? 0}
      onPick={props.onPick}
      onAng={props.onAng}
      onPose={props.onPose}
      onPoseBegin={props.onPoseBegin}
      onPickPart={props.onPickPart}
      onPickParts={props.onPickParts ?? (() => undefined)}
      onBox={props.onBox}
      onBoxes={props.onBoxes ?? (() => undefined)}
      onRotates={props.onRotates ?? (() => undefined)}
      onScales={props.onScales ?? (() => undefined)}
      onRigs={props.onRigs ?? (() => undefined)}
      objectMode={!props.skeleton && props.edit !== true}
      onDraftPart={props.onDraftPart}
      onDraftBone={props.onDraftBone}
      onBoneDraft={props.onBoneDraft}
      onPickPoint={props.onPickPoint}
      onPickSecond={props.onPickSecond}
      onAddPoint={props.onAddPoint}
      onPoints={props.onPoints}
      onInsertPoint={props.onInsertPoint}
      onPickEdge={props.onPickEdge}
      onPickFace={props.onPickFace}
      facePick={props.facePick ?? null}
      onPickFaceSplit={props.onPickFaceSplit}
      brushActive={props.brushActive ?? false}
      onBrushStroke={props.onBrushStroke}
      eraseActive={props.eraseActive ?? false}
      onErase={props.onErase}
      fieldOn={props.fieldOn ?? false}
      fieldR={props.fieldR ?? 14}
      onFieldPoints={props.onFieldPoints}
      previewPart={props.previewPart ?? null}
      refView={refViewOf(props.refs)}
    />
  );
}
