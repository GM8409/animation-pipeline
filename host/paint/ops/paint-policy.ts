// 绘画台的状态策略：draw 的 mode / sub / skTab / tool 判断收在这一张表里。
//
// 只做纯函数：输入当前状态与选择，输出“这一面能做什么、为什么不能”。
// UI 和 handler 都读同一张表；这里不写 React、不读 store、不碰文件。
import type { PaintEditSub } from '../canvas/paint-points.ts';

export type PaintMode = 'object' | 'edit' | 'skeleton';
export type PaintSkeletonTab = 'tree' | 'pose';
export type PaintTool = 'select' | 'create' | 'brush' | 'add';
export type PaintSurface = 'object' | 'edit-shape' | 'edit-bone' | 'skeleton-tree' | 'skeleton-pose';

export const PAINT_ACTION_IDS = [
  'createShape',
  'createBoneChain',
  'bind',
  'unbind',
  'enterEdit',
  'editGeometry',
  'editRig',
  'addRoot',
  'addChild',
  'deleteBone',
  'pose',
  'weight',
  'deleteSelection',
  'layerAdd',
  'layerDup',
  'layerDelete',
  'layerRename',
  'layerVisible',
  'layerLock',
] as const;

export type PaintActionId = (typeof PAINT_ACTION_IDS)[number];
export type PaintLayerActionId = 'layerAdd' | 'layerDup' | 'layerDelete' | 'layerRename' | 'layerVisible' | 'layerLock';

export interface PaintSelection {
  /** 选中的部件总数（任意画法都算，删除 / 绑定按这个门槛）。 */
  readonly shapes: number;
  readonly bones: number;
  /** 其中具备点 / 线 / 面几何的数量（几何编辑按这个门槛）；缺省沿用 shapes 口径。 */
  readonly geometry?: number;
  /** 其中可进编辑态续画笔迹的数量（手绘实例 / 几何挂笔）；缺省沿用 shapes 口径。 */
  readonly brushEdit?: number;
}

export interface PaintPolicyInput {
  readonly mode: PaintMode;
  readonly editSub: PaintEditSub;
  readonly skeletonTab: PaintSkeletonTab;
  readonly tool: PaintTool;
  readonly hasProject: boolean;
  readonly hasSkeleton: boolean;
  readonly boneCount: number;
  readonly selection: PaintSelection;
  /** 当前选中实例所在图层是否锁定；没有选中实例时为 false。 */
  readonly partLocked: boolean;
  /** 当前绘制所在图层是否锁定；创建几何看这个，不靠有没有选中实例。 */
  readonly layerLocked: boolean;
  /** 当前选中的那根骨是否有可归点的绑定几何（weight 用）。 */
  readonly selectedBoneBound: boolean;
  /** 当前选中的骨是否还在骨架里（draw `editView`：骨不存在 → 禁入编辑）；缺省按存在处理。 */
  readonly boneExists?: boolean;
  /** 骨架行眼睛是否显示（draw `editView`：`sk.visible === false` → 禁入编辑）；缺省按显示处理。 */
  readonly bonesVisible?: boolean;
  /** 这份素材的层数；没有素材时为 0。 */
  readonly layerCount: number;
  /** 绘画层数量（不含参考层）；缺省按 layerCount 算。用于「不能删掉最后一个绘画层」。 */
  readonly paintLayerCount?: number;
  /** 当前选中的层是不是参考图层（删除参考层不受绘画层数量限制）。 */
  readonly activeIsRef?: boolean;
  /** 当前有可操作的层（层数组非空；会话没点层时默认第一层）。 */
  readonly hasActiveLayer: boolean;
}

export interface PaintActionState {
  readonly visible: boolean;
  readonly enabled: boolean;
  readonly reason: string;
}

export interface PaintCapabilities {
  readonly create: boolean;
  readonly bind: boolean;
  readonly editGeometry: boolean;
  readonly editRig: boolean;
  readonly pose: boolean;
  readonly weight: boolean;
  readonly selectShapes: 'all' | 'active' | 'none';
  readonly selectBones: boolean;
  readonly visibleShapes: 'all' | 'active' | 'tree' | 'bound';
}

export interface PaintPolicy {
  readonly surface: PaintSurface;
  readonly capabilities: PaintCapabilities;
  readonly actions: Readonly<Record<PaintActionId, PaintActionState>>;
}

/** 五个面只由 mode + editSub + skeletonTab 算，不允许组件自己拼。 */
export function paintSurfaceOf(
  mode: PaintMode,
  editSub: PaintEditSub,
  skeletonTab: PaintSkeletonTab,
): PaintSurface {
  if (mode === 'skeleton') return skeletonTab === 'pose' ? 'skeleton-pose' : 'skeleton-tree';
  if (mode === 'edit') return editSub === 'bone' ? 'edit-bone' : 'edit-shape';
  return 'object';
}

function capsOf(surface: PaintSurface): PaintCapabilities {
  const object = surface === 'object';
  const editShape = surface === 'edit-shape';
  const editBone = surface === 'edit-bone';
  return {
    create: object,
    bind: object,
    editGeometry: editShape,
    editRig: editBone,
    pose: surface === 'skeleton-pose',
    weight: editBone,
    selectShapes: object ? 'all' : (editShape ? 'active' : 'none'),
    selectBones: object || editBone || surface === 'skeleton-tree' || surface === 'skeleton-pose',
    visibleShapes: object ? 'all' : (editShape ? 'active' : (editBone ? 'tree' : 'bound')),
  };
}

function act(visible: boolean, enabled: boolean, reason: string): PaintActionState {
  return { visible, enabled: visible && enabled, reason: visible && enabled ? '' : reason };
}

/** 层按钮只由工程 / 层数 / 当前层决定；与绘画面无关，所以单独成函数给侧栏复用。 */
export function paintLayerActions(
  input: Pick<PaintPolicyInput, 'hasProject' | 'layerCount' | 'hasActiveLayer' | 'paintLayerCount' | 'activeIsRef'>,
): Record<PaintLayerActionId, PaintActionState> {
  const noProject = input.hasProject ? '' : '当前没有工程';
  const noLayer = input.hasActiveLayer ? '' : '先选一层';
  const canDelete = input.activeIsRef === true ? input.layerCount > 1 : (input.paintLayerCount ?? input.layerCount) > 1;
  return {
    layerAdd: act(input.hasProject, input.hasProject, noProject),
    layerDup: act(input.hasProject, input.hasProject && input.hasActiveLayer, noProject !== '' ? noProject : noLayer + '再复制'),
    layerDelete: act(
      input.hasProject,
      input.hasProject && input.hasActiveLayer && canDelete,
      noProject !== '' ? noProject : (input.hasActiveLayer ? '至少保留一层绘画图层' : noLayer + '再删除'),
    ),
    layerRename: act(input.hasProject, input.hasProject && input.hasActiveLayer, noProject !== '' ? noProject : noLayer + '再改名'),
    layerVisible: act(input.hasProject, input.hasProject && input.hasActiveLayer, noProject !== '' ? noProject : noLayer + '再显隐'),
    layerLock: act(input.hasProject, input.hasProject && input.hasActiveLayer, noProject !== '' ? noProject : noLayer + '再锁定'),
  };
}

/** 绑定 / 解绑两格：门槛都是"对象态 + 有工程 + 没锁"，只是文案侧重不同。 */
function bindActions(input: PaintPolicyInput, caps: PaintCapabilities, selected: number) {
  const noProject = input.hasProject ? '' : '当前没有工程';
  const lockReason = input.partLocked ? '选中实例所在图层已锁定，请先解锁' : '';
  return {
    bind: act(
      caps.bind,
      input.hasProject && input.hasSkeleton && selected > 0 && !input.partLocked,
      !caps.bind ? '绑定只在对象模式可用'
        : (noProject !== '' ? noProject
          : (lockReason !== '' ? lockReason
            : (!input.hasSkeleton ? '工程还没有骨架，请先创建骨' : '先选骨或实例，再点「绑定」'))),
    ),
    unbind: act(
      caps.bind,
      input.hasProject && input.selection.shapes > 0 && !input.partLocked,
      !caps.bind ? '解绑只在对象模式可用'
        : (noProject !== '' ? noProject : (lockReason !== '' ? lockReason : '先选择要解绑的实例')),
    ),
  };
}

function actionOf(input: PaintPolicyInput, caps: PaintCapabilities): Record<PaintActionId, PaintActionState> {
  const boneExists = input.boneExists ?? true;
  const bonesVisible = input.bonesVisible ?? true;
  const object = caps.create;
  const editShape = caps.editGeometry;
  const editBone = caps.editRig;
  const skeletonPose = caps.pose;
  const selected = input.selection.shapes + input.selection.bones;
  const geometry = input.selection.geometry ?? input.selection.shapes;
  const brushEdit = input.selection.brushEdit ?? input.selection.shapes;
  const partEditable = geometry > 0 || brushEdit > 0;
  const noProject = input.hasProject ? '' : '当前没有工程';
  const createReason = noProject !== '' ? noProject : (input.layerLocked ? '当前图层已锁定，请先解锁' : '创建只在对象模式可用');
  return {
    createShape: act(object, input.hasProject && !input.layerLocked, createReason),
    createBoneChain: act(object, input.hasProject, noProject !== '' ? noProject : '创建只在对象模式可用'),
    ...bindActions(input, caps, selected),
    editGeometry: act(
      editShape,
      editShape && geometry > 0 && !input.partLocked,
      !editShape ? '几何编辑只在编辑 · 点 / 线 / 面可用'
        : (geometry === 0 ? '先在对象态选一个几何实例'
          : (input.partLocked ? '实例所在图层已锁定，请先解锁' : '当前实例不可编辑')),
    ),
    // 进编辑的门槛（draw `editView`：没选实例 / 骨时按钮点不动；骨不存在或骨架隐藏也禁入）。
    // 已经在编辑态时恒可点，用同一个按钮退出；否则一旦把选择丢了就再也点不出来。
    enterEdit: act(
      true,
      input.hasProject && (input.mode === 'edit'
        || partEditable
        || (input.selection.bones > 0 && boneExists && bonesVisible)),
      noProject !== '' ? noProject
        : (input.mode === 'edit' ? ''
          : input.selection.bones > 0
            ? (!boneExists ? '选中的骨架已不存在，请重新选择'
              : (!bonesVisible ? '骨架当前隐藏，请先显示' : '先在对象态选一块实例或一根骨，再点「编辑」'))
            : (input.selection.shapes > 0 && !partEditable
              ? '选中的实例没有点 / 线 / 面，也不能续画笔迹'
              : '先在对象态选一块实例或一根骨，再点「编辑」')),
    ),
    editRig: act(editBone, editBone, '骨架结构只在编辑 · 骨架可用'),
    addRoot: act(
      editBone && input.boneCount === 0,
      editBone && input.boneCount === 0,
      '添加根骨只在编辑 · 骨架、且空骨架时可用',
    ),
    addChild: act(
      editBone,
      editBone && input.selection.bones === 1,
      '添加子骨要先在编辑 · 骨架选中一根骨',
    ),
    deleteBone: act(
      editBone,
      editBone && input.selection.bones === 1,
      '删骨要先在编辑 · 骨架选中一根骨',
    ),
    pose: act(
      skeletonPose,
      skeletonPose && input.hasSkeleton && input.boneCount > 0,
      !skeletonPose ? '姿态只在骨架 · 姿态可用'
        : (!input.hasSkeleton || input.boneCount === 0 ? '还没有骨，先进入骨架编辑创建' : '当前没有可摆的骨'),
    ),
    weight: act(
      editBone,
      editBone && input.selection.bones === 1 && input.selectedBoneBound,
      !editBone ? '归点笔刷只在编辑 · 骨架可用'
        : (input.selection.bones !== 1 ? '归点笔刷一次只刷一根骨：先单选一根骨'
          : (!input.selectedBoneBound ? '选中骨无可归点目标，请先绑定一个几何实例' : '当前骨不可刷')),
    ),
    deleteSelection: act(
      object,
      object && selected > 0 && !input.partLocked,
      !object ? '对象删除只在对象模式可用'
        : (selected === 0 ? '先选择要删除的实例或骨'
          : (input.partLocked ? '选中实例所在图层已锁定，请先解锁' : '当前选择不可删除')),
    ),
    ...paintLayerActions(input),
  };
}

/** 唯一策略入口：状态进，能力 / 动作出。 */
export function paintPolicy(input: PaintPolicyInput): PaintPolicy {
  const surface = paintSurfaceOf(input.mode, input.editSub, input.skeletonTab);
  const capabilities = capsOf(surface);
  return { surface, capabilities, actions: actionOf(input, capabilities) };
}
