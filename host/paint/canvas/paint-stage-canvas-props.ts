// `PaintStageProps` → `PaintCanvasProps` 的适配器：把"舞台上的状态"摊成画布认的字段。
//
// 为什么不用 `<PaintCanvas {...props} />`：两边名字并不一一对应（`refs`→`refView`、
// `skeleton`/`edit`/`editSub`→`showBones`/`boneEdit`/`poseMode`），展开会把
// "画布能看到哪些状态"藏进隐式约定里。
//
// 这里按"取景 / 骨 / 拾取 / 编辑点面 / 手绘与引力场 / 创建 / 落盘回调"七组分开写，
// 每组只碰自己那几个键；`canvasViewOf` 的返回类型是 `Omit<PaintCanvasProps,'proto'>`，
// 少一个**必填**键 tsc 直接报。可选键靠下面那条编译期兜底（漏了也会报）。
import type { PaintCanvasProps } from './paint-canvas-props.ts';
import type { PaintRefView } from './paint-ref-types.ts';
import type { PaintStageProps } from './paint-stage-model.ts';

type View = Omit<PaintCanvasProps, 'proto'>;
type StageRefs = PaintStageProps['refs'];

const noop = (): void => undefined;

/** 四个"由三态推出来"的开关：骨架态 / 编辑态 / 对象态各显示什么，只算一次。 */
export function flagsOf(props: PaintStageProps): {
  boneEdit: boolean;
  objectMode: boolean;
  showBones: boolean;
  poseMode: boolean;
} {
  const boneEdit = props.edit === true && props.editSub === 'bone';
  const objectMode = !props.skeleton && props.edit !== true;
  return {
    boneEdit,
    objectMode,
    // 骨架显隐的「骨架」行眼睛（draw `sk.visible === false` 时画布整支不画骨架）
    showBones: props.bonesVisible !== false && (props.skeleton || boneEdit || props.bindPick === true || objectMode),
    poseMode: props.skeleton && (props.skeletonTab ?? 'pose') === 'pose',
  };
}

/** 参考图：`PaintRefHandle` 的散字段收成画布要的那一个对象。 */
function refViewOf(refs: StageRefs): PaintRefView | null {
  if (refs === null || refs === undefined) return null;
  return {
    layers: refs.layers,
    activeLayerId: refs.activeRefId,
    legacy: refs.legacy,
    pending: refs.pending,
  };
}

/** 取景：尺寸、缩放回填、网格 / 坐标轴、适配钥匙、视角锚定、素材换代钥匙。 */
const frameOf = (p: PaintStageProps): Pick<View, 'width' | 'height' | 'scaleRef' | 'sharedViewRef' | 'showGrid' | 'showAxes' | 'solid' | 'showOthers' | 'layer' | 'fitKey' | 'focus' | 'sceneKey' | 'draftHeld'> => ({
  draftHeld: p.draftHeld ?? false,
  width: p.width,
  height: p.height,
  scaleRef: p.scaleRef,
  sharedViewRef: p.sharedViewRef,
  showGrid: p.showGrid ?? true,
  showAxes: p.showAxes ?? true,
  solid: p.solid ?? false,
  showOthers: p.showOthers ?? true,
  layer: p.layer ?? null,
  fitKey: p.fitKey ?? 0,
  focus: p.focus ?? null,
  // 换素材时 `useCanvasFitOnModeSwitch` 靠它清 fit 缓存，重新适配一次（proto 没有 id）。
  sceneKey: p.found?.path ?? '',
});

/** 骨：选中的骨 / 多选整组、显示开关、骨架树、姿态与 IK、归点笔刷。 */
const bonesOf = (
  p: PaintStageProps,
  flags: ReturnType<typeof flagsOf>,
): Pick<View, 'bone' | 'selBones' | 'showBones' | 'boneEdit' | 'objectMode' | 'tree' | 'poseMode' | 'pose' | 'ik' | 'ikOn' | 'weight'> => ({
  bone: p.bone,
  selBones: p.selBones ?? [],
  showBones: flags.showBones,
  boneEdit: flags.boneEdit,
  objectMode: flags.objectMode,
  tree: p.tree ?? [],
  poseMode: flags.poseMode,
  pose: p.pose ?? {},
  ik: p.ik ?? null,
  ikOn: p.ikOn ?? true,
  weight: p.weight ?? null,
});

/** 拾取：对象态多选、绑定 / 超级选择 / 迁入、框选、拆面。 */
const picksOf = (
  p: PaintStageProps,
): Pick<View, 'part' | 'parts' | 'bindPick' | 'bindPickMode' | 'superPick' | 'onSuperPick' | 'pullMode' | 'onPullPart' | 'onBindPart' | 'onBindBone' | 'onBindCancel' | 'onPick' | 'onPickPart' | 'onPickParts' | 'facePick' | 'onPickFaceSplit'> => ({
  part: p.part,
  parts: p.parts ?? [],
  bindPick: p.bindPick ?? false,
  bindPickMode: p.bindPickMode ?? null,
  superPick: p.superPick ?? false,
  onSuperPick: p.onSuperPick ?? noop,
  pullMode: p.pullMode ?? false,
  onPullPart: p.onPullPart ?? noop,
  onBindPart: p.onBindPart,
  onBindBone: p.onBindBone,
  onBindCancel: p.onBindCancel,
  onPick: p.onPick,
  onPickPart: p.onPickPart,
  onPickParts: p.onPickParts ?? noop,
  facePick: p.facePick ?? null,
  onPickFaceSplit: p.onPickFaceSplit,
});

/** 编辑点 / 边 / 面：子态、加点、两个选中点、选中边面与四条落盘回调。 */
const editOf = (
  p: PaintStageProps,
): Pick<View, 'edit' | 'editSub' | 'addMode' | 'point' | 'point2' | 'points' | 'edges' | 'faces' | 'onPickPoint' | 'onPickSecond' | 'onPickPoints' | 'onPickEdges' | 'onPickFaces' | 'onAddPoint' | 'onPoints' | 'onInsertPoint' | 'onPickEdge' | 'onPickFace'> => ({
  edit: p.edit ?? false,
  editSub: p.editSub ?? 'point',
  addMode: p.addMode ?? null,
  point: p.point ?? null,
  point2: p.point2 ?? null,
  points: p.points ?? [],
  edges: p.edges ?? null,
  faces: p.faces ?? [],
  onPickPoint: p.onPickPoint,
  onPickSecond: p.onPickSecond,
  onPickPoints: p.onPickPoints,
  onPickEdges: p.onPickEdges,
  onPickFaces: p.onPickFaces,
  onAddPoint: p.onAddPoint,
  onPoints: p.onPoints,
  onInsertPoint: p.onInsertPoint,
  onPickEdge: p.onPickEdge,
  onPickFace: p.onPickFace,
});

/** 手绘 / 橡皮 / 引力场：两个会话开关 + 预览块。 */
const brushOf = (
  p: PaintStageProps,
): Pick<View, 'brushActive' | 'onBrushStroke' | 'eraseActive' | 'eraserWidth' | 'onErase' | 'fieldOn' | 'fieldR' | 'onFieldPoints' | 'previewPart'> => ({
  brushActive: p.brushActive ?? false,
  onBrushStroke: p.onBrushStroke,
  eraseActive: p.eraseActive ?? false,
  eraserWidth: p.eraserWidth,
  onErase: p.onErase,
  fieldOn: p.fieldOn ?? false,
  fieldR: p.fieldR ?? 14,
  onFieldPoints: p.onFieldPoints,
  previewPart: p.previewPart ?? null,
});

/** 创建几何：工具、选项、两把钥匙、三条交回（部件 / 骨链 / 待定点数）。 */
const createOf = (
  p: PaintStageProps,
): Pick<View, 'createTool' | 'createOpts' | 'pendingId' | 'finishKey' | 'cancelKey' | 'onDraftPart' | 'onDraftBone' | 'onBoneDraft' | 'onCreateDone' | 'onCreateDiscard'> => ({
  createTool: p.createTool,
  createOpts: p.createOpts ?? {},
  pendingId: p.pendingId ?? null,
  finishKey: p.finishKey ?? 0,
  cancelKey: p.cancelKey ?? 0,
  onDraftPart: p.onDraftPart,
  onDraftBone: p.onDraftBone,
  onBoneDraft: p.onBoneDraft,
  onCreateDone: p.onCreateDone,
  onCreateDiscard: p.onCreateDiscard,
});

/** 落盘与量感回调：角度 / 姿态、盒、整组变换、骨树、参考图。 */
const ioOf = (
  p: PaintStageProps,
): Pick<View, 'onAng' | 'onBoneEdit' | 'onPose' | 'onPoseBegin' | 'onBox' | 'onBoxes' | 'onRotates' | 'onScales' | 'onRigs' | 'refView' | 'onRefPlace' | 'onRefBox' | 'onPickRefLayer'> => ({
  onAng: p.onAng,
  onBoneEdit: p.onBoneEdit,
  onPose: p.onPose,
  onPoseBegin: p.onPoseBegin,
  onBox: p.onBox,
  onBoxes: p.onBoxes ?? noop,
  onRotates: p.onRotates ?? noop,
  onScales: p.onScales ?? noop,
  onRigs: p.onRigs ?? noop,
  refView: refViewOf(p.refs),
  onRefPlace: p.onRefPlace,
  onRefBox: p.onRefBox,
  onPickRefLayer: p.onPickRefLayer,
});

/** 除 `proto` 外的全部画布字段（`proto` 由舞台按收窄后的 fig 素材单独给）。 */
export function canvasViewOf(props: PaintStageProps): View {
  const flags = flagsOf(props);
  return {
    ...frameOf(props),
    ...bonesOf(props, flags),
    ...picksOf(props),
    ...editOf(props),
    ...brushOf(props),
    ...createOf(props),
    ...ioOf(props),
  };
}

// 编译期兜底：`View` 的每个可选键也必须落在某一组里。漏键时 `Missing` 不是 `never`，
// 下面这行会报"Type 'true' is not assignable"，比等 UI 上少一个开关才发现要早得多。
type OptionalOf<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];
type Covered =
  | keyof ReturnType<typeof frameOf>
  | keyof ReturnType<typeof bonesOf>
  | keyof ReturnType<typeof picksOf>
  | keyof ReturnType<typeof editOf>
  | keyof ReturnType<typeof brushOf>
  | keyof ReturnType<typeof createOf>
  | keyof ReturnType<typeof ioOf>;
type Uncovered = Exclude<OptionalOf<View>, Covered>;
export const _everyOptionalKeyCovered: Uncovered extends never ? true : Uncovered = true;
