// 绘画台的状态策略：draw 的 mode / sub / skTab / tool 判断收在这一张表里。
//
// 只做纯函数：输入当前状态与选择，输出“这一面能做什么、为什么不能”。
// UI 和 handler 都读同一张表；这里不写 React、不读 store、不碰文件。
import type { PaintEditSub } from './paint-points.ts';

export type PaintMode = 'object' | 'edit' | 'skeleton';
export type PaintSkeletonTab = 'tree' | 'pose';
export type PaintTool = 'select' | 'create' | 'brush' | 'add';
export type PaintSurface = 'object' | 'edit-shape' | 'edit-bone' | 'skeleton-tree' | 'skeleton-pose';

export const PAINT_ACTION_IDS = [
  'createShape',
  'createBoneChain',
  'bind',
  'unbind',
  'editGeometry',
  'editRig',
  'addRoot',
  'addChild',
  'deleteBone',
  'pose',
  'weight',
  'deleteSelection',
] as const;

export type PaintActionId = (typeof PAINT_ACTION_IDS)[number];

export interface PaintSelection {
  readonly shapes: number;
  readonly bones: number;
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
  /** 当前选中的那根骨是否有可归点的绑定几何（weight 用）。 */
  readonly selectedBoneBound: boolean;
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

function actionOf(input: PaintPolicyInput, caps: PaintCapabilities): Record<PaintActionId, PaintActionState> {
  const object = caps.create;
  const editShape = caps.editGeometry;
  const editBone = caps.editRig;
  const skeletonPose = caps.pose;
  const selected = input.selection.shapes + input.selection.bones;
  const noProject = input.hasProject ? '' : '当前没有工程';
  const createReason = noProject !== '' ? noProject : (input.partLocked ? '当前图层已锁定，请先解锁' : '创建只在对象模式可用');
  return {
    createShape: act(object, input.hasProject && !input.partLocked, createReason),
    createBoneChain: act(object, input.hasProject, noProject !== '' ? noProject : '创建只在对象模式可用'),
    bind: act(
      caps.bind,
      input.hasProject && input.hasSkeleton && selected > 0,
      !caps.bind ? '绑定只在对象模式可用'
        : (noProject !== '' ? noProject
          : (!input.hasSkeleton ? '工程还没有骨架，请先创建骨'
            : '先选骨或实例，再点「绑定」')),
    ),
    unbind: act(
      caps.bind,
      input.hasProject && input.selection.shapes > 0,
      !caps.bind ? '解绑只在对象模式可用'
        : (noProject !== '' ? noProject : '先选择要解绑的实例'),
    ),
    editGeometry: act(
      editShape,
      editShape && input.selection.shapes > 0 && !input.partLocked,
      !editShape ? '几何编辑只在编辑 · 点 / 线 / 面可用'
        : (input.selection.shapes === 0 ? '先在对象态选一个几何实例'
          : (input.partLocked ? '实例所在图层已锁定，请先解锁' : '当前实例不可编辑')),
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
  };
}

/** 唯一策略入口：状态进，能力 / 动作出。 */
export function paintPolicy(input: PaintPolicyInput): PaintPolicy {
  const surface = paintSurfaceOf(input.mode, input.editSub, input.skeletonTab);
  const capabilities = capsOf(surface);
  return { surface, capabilities, actions: actionOf(input, capabilities) };
}
