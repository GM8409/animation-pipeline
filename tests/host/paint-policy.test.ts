// 绘画台状态策略：只测面、能力与动作，不测 UI，不用坐标夹具。
import { describe, expect, it } from 'vitest';
import { paintPolicy, paintSurfaceOf } from '../../host/paint/ops/paint-policy.ts';
import type { PaintPolicyInput } from '../../host/paint/ops/paint-policy.ts';

function input(overrides: Partial<PaintPolicyInput> = {}): PaintPolicyInput {
  return {
    mode: 'object',
    editSub: 'point',
    skeletonTab: 'tree',
    tool: 'select',
    hasProject: true,
    hasSkeleton: true,
    boneCount: 1,
    selection: { shapes: 0, bones: 0 },
    partLocked: false,
    layerLocked: false,
    selectedBoneBound: false,
    layerCount: 1,
    hasActiveLayer: true,
    ...overrides,
  };
}

describe('绘画台状态策略', () => {
  it('五个面只由 mode + editSub + skeletonTab 决定', () => {
    expect(paintSurfaceOf('object', 'bone', 'pose')).toBe('object');
    expect(paintSurfaceOf('edit', 'point', 'tree')).toBe('edit-shape');
    expect(paintSurfaceOf('edit', 'bone', 'tree')).toBe('edit-bone');
    expect(paintSurfaceOf('skeleton', 'point', 'tree')).toBe('skeleton-tree');
    expect(paintSurfaceOf('skeleton', 'point', 'pose')).toBe('skeleton-pose');
  });

  it('能力表照 draw：创建/绑定只在对象，结构在编辑骨架，姿态在骨架姿态', () => {
    const object = paintPolicy(input()).capabilities;
    expect(object).toMatchObject({
      create: true,
      bind: true,
      editGeometry: false,
      editRig: false,
      pose: false,
      selectShapes: 'all',
      selectBones: true,
      visibleShapes: 'all',
    });

    const shape = paintPolicy(input({ mode: 'edit', editSub: 'face' })).capabilities;
    expect(shape).toMatchObject({
      create: false,
      bind: false,
      editGeometry: true,
      editRig: false,
      pose: false,
      selectShapes: 'active',
      selectBones: false,
      visibleShapes: 'active',
    });

    const bone = paintPolicy(input({ mode: 'edit', editSub: 'bone' })).capabilities;
    expect(bone).toMatchObject({
      create: false,
      bind: false,
      editGeometry: false,
      editRig: true,
      weight: true,
      selectShapes: 'none',
      selectBones: true,
      visibleShapes: 'tree',
    });

    const tree = paintPolicy(input({ mode: 'skeleton', skeletonTab: 'tree' })).capabilities;
    expect(tree).toMatchObject({
      create: false,
      bind: false,
      editRig: false,
      pose: false,
      selectShapes: 'none',
      selectBones: true,
      visibleShapes: 'bound',
    });

    const pose = paintPolicy(input({ mode: 'skeleton', skeletonTab: 'pose' })).capabilities;
    expect(pose).toMatchObject({
      create: false,
      bind: false,
      editRig: false,
      pose: true,
      selectShapes: 'none',
      selectBones: true,
      visibleShapes: 'bound',
    });
  });

  it('添加根骨只在编辑骨架、空骨架时可见且可用；有骨后隐藏', () => {
    const empty = paintPolicy(input({ mode: 'edit', editSub: 'bone', boneCount: 0 }));
    expect(empty.actions.addRoot).toEqual({ visible: true, enabled: true, reason: '' });

    const nonEmpty = paintPolicy(input({ mode: 'edit', editSub: 'bone', boneCount: 2 }));
    expect(nonEmpty.actions.addRoot.visible).toBe(false);
    expect(nonEmpty.actions.addRoot.enabled).toBe(false);

    const skeleton = paintPolicy(input({ mode: 'skeleton', skeletonTab: 'pose', boneCount: 0 }));
    expect(skeleton.actions.addRoot.visible).toBe(false);
  });

  it('绑定只在对象态；缺工程/骨架/选择各有原因', () => {
    const ok = paintPolicy(input({ selection: { shapes: 1, bones: 0 } }));
    expect(ok.actions.bind).toMatchObject({ visible: true, enabled: true });

    const noSkeleton = paintPolicy(input({ hasSkeleton: false, selection: { shapes: 1, bones: 0 } }));
    expect(noSkeleton.actions.bind.enabled).toBe(false);
    expect(noSkeleton.actions.bind.reason).toContain('还没有骨架');

    const noSelection = paintPolicy(input());
    expect(noSelection.actions.bind.enabled).toBe(false);
    expect(noSelection.actions.bind.reason).toContain('先选骨或实例');

    const edit = paintPolicy(input({ mode: 'edit', editSub: 'point', selection: { shapes: 1, bones: 0 } }));
    expect(edit.actions.bind.visible).toBe(false);
    expect(edit.actions.bind.reason).toContain('只在对象模式');

    const locked = paintPolicy(input({ selection: { shapes: 1, bones: 0 }, partLocked: true }));
    expect(locked.actions.bind.enabled).toBe(false);
    expect(locked.actions.bind.reason).toContain('锁定');
    expect(locked.actions.unbind.enabled).toBe(false);
  });

  it('创建几何受对象态与图层锁限制；骨链不受图层锁影响', () => {
    const object = paintPolicy(input());
    expect(object.actions.createShape.enabled).toBe(true);
    expect(object.actions.createBoneChain.enabled).toBe(true);

    const locked = paintPolicy(input({ partLocked: true, layerLocked: true }));
    expect(locked.actions.createShape.enabled).toBe(false);
    expect(locked.actions.createShape.reason).toContain('锁定');
    expect(locked.actions.createBoneChain.enabled).toBe(true);

    const layerOnly = paintPolicy(input({ layerLocked: true }));
    expect(layerOnly.actions.createShape.enabled).toBe(false);
    expect(layerOnly.actions.createBoneChain.enabled).toBe(true);

    const edit = paintPolicy(input({ mode: 'edit', editSub: 'bone' }));
    expect(edit.actions.createShape.visible).toBe(false);
    expect(edit.actions.createBoneChain.visible).toBe(false);
  });

  it('姿态只在骨架姿态、有骨时可用；骨架树不摆姿态', () => {
    const pose = paintPolicy(input({ mode: 'skeleton', skeletonTab: 'pose', boneCount: 2 }));
    expect(pose.actions.pose).toMatchObject({ visible: true, enabled: true });

    const tree = paintPolicy(input({ mode: 'skeleton', skeletonTab: 'tree', boneCount: 2 }));
    expect(tree.actions.pose.visible).toBe(false);

    const empty = paintPolicy(input({ mode: 'skeleton', skeletonTab: 'pose', boneCount: 0, hasSkeleton: false }));
    expect(empty.actions.pose.enabled).toBe(false);
    expect(empty.actions.pose.reason).toContain('还没有骨');
  });

  it('归点笔刷只在编辑骨架、单选一根有绑定目标的骨时可用', () => {
    const ok = paintPolicy(input({
      mode: 'edit', editSub: 'bone', selection: { shapes: 0, bones: 1 }, selectedBoneBound: true,
    }));
    expect(ok.actions.weight).toMatchObject({ visible: true, enabled: true });

    const noTarget = paintPolicy(input({
      mode: 'edit', editSub: 'bone', selection: { shapes: 0, bones: 1 }, selectedBoneBound: false,
    }));
    expect(noTarget.actions.weight.enabled).toBe(false);
    expect(noTarget.actions.weight.reason).toContain('无可归点目标');

    const two = paintPolicy(input({
      mode: 'edit', editSub: 'bone', selection: { shapes: 0, bones: 2 }, selectedBoneBound: true,
    }));
    expect(two.actions.weight.enabled).toBe(false);
    expect(two.actions.weight.reason).toContain('一次只刷一根骨');
  });

  it('加子骨 / 删骨只在编辑骨架且选了一根骨时可用', () => {
    const ok = paintPolicy(input({ mode: 'edit', editSub: 'bone', selection: { shapes: 0, bones: 1 } }));
    expect(ok.actions.addChild.enabled).toBe(true);
    expect(ok.actions.deleteBone.enabled).toBe(true);

    const none = paintPolicy(input({ mode: 'edit', editSub: 'bone' }));
    expect(none.actions.addChild.enabled).toBe(false);
    expect(none.actions.addChild.reason).toContain('选中一根骨');
  });

  it('对象删除只在对象态；锁定或空选择都禁用', () => {
    const ok = paintPolicy(input({ selection: { shapes: 1, bones: 0 } }));
    expect(ok.actions.deleteSelection.enabled).toBe(true);

    const empty = paintPolicy(input());
    expect(empty.actions.deleteSelection.enabled).toBe(false);
    expect(empty.actions.deleteSelection.reason).toContain('先选择');

    const locked = paintPolicy(input({ selection: { shapes: 1, bones: 0 }, partLocked: true }));
    expect(locked.actions.deleteSelection.enabled).toBe(false);
    expect(locked.actions.deleteSelection.reason).toContain('锁定');

    const edit = paintPolicy(input({ mode: 'edit', editSub: 'point', selection: { shapes: 1, bones: 0 } }));
    expect(edit.actions.deleteSelection.visible).toBe(false);
  });

  it('层按钮：没工程 / 没当前层 / 只剩一层各有状态，不只靠 disabled 猜', () => {
    const ok = paintPolicy(input({ layerCount: 2 })).actions;
    expect(ok.layerAdd).toMatchObject({ enabled: true, reason: '' });
    expect(ok.layerDup.enabled).toBe(true);
    expect(ok.layerDelete).toMatchObject({ enabled: true, reason: '' });
    expect(ok.layerRename.enabled).toBe(true);
    expect(ok.layerVisible.enabled).toBe(true);
    expect(ok.layerLock.enabled).toBe(true);

    const last = paintPolicy(input({ layerCount: 1 })).actions;
    expect(last.layerDelete.enabled).toBe(false);
    expect(last.layerDelete.reason).toContain('至少保留一层');

    const noActive = paintPolicy(input({ hasActiveLayer: false })).actions;
    expect(noActive.layerDup.enabled).toBe(false);
    expect(noActive.layerDup.reason).toContain('先选一层');

    const noProject = paintPolicy(input({ hasProject: false, layerCount: 0, hasActiveLayer: false })).actions;
    expect(noProject.layerAdd.enabled).toBe(false);
    expect(noProject.layerDelete.reason).toContain('没有工程');
  });

  it('进编辑要有选择：没选实例 / 骨时按钮点不动，已在编辑态时恒可点', () => {
    const empty = paintPolicy(input());
    expect(empty.actions.enterEdit.enabled).toBe(false);
    expect(empty.actions.enterEdit.reason).toContain('先');

    const part = paintPolicy(input({ selection: { shapes: 1, bones: 0 } }));
    expect(part.actions.enterEdit).toMatchObject({ visible: true, enabled: true, reason: '' });

    const bone = paintPolicy(input({ selection: { shapes: 0, bones: 1 } }));
    expect(bone.actions.enterEdit.enabled).toBe(true);

    // 已在编辑态：按钮变成出口，不能再被门槛挡住。
    const inside = paintPolicy(input({ mode: 'edit', editSub: 'point' }));
    expect(inside.actions.enterEdit.enabled).toBe(true);

    const noProject = paintPolicy(input({ hasProject: false, selection: { shapes: 1, bones: 0 } }));
    expect(noProject.actions.enterEdit.enabled).toBe(false);
    expect(noProject.actions.enterEdit.reason).toContain('没有工程');
  });

  it('非几何实例：删除照旧可用，进编辑 / 几何编辑按能力位拦截（手绘可续画）', () => {
    const text = paintPolicy(input({ selection: { shapes: 1, bones: 0, geometry: 0, brushEdit: 0 } }));
    expect(text.actions.deleteSelection.enabled).toBe(true);
    expect(text.actions.enterEdit.enabled).toBe(false);
    expect(text.actions.enterEdit.reason).toContain('没有点');
    expect(paintPolicy(input({ mode: 'edit', editSub: 'point', selection: { shapes: 1, bones: 0, geometry: 0, brushEdit: 0 } })).actions.editGeometry.enabled).toBe(false);

    const stroke = paintPolicy(input({ selection: { shapes: 1, bones: 0, geometry: 0, brushEdit: 1 } }));
    expect(stroke.actions.enterEdit.enabled).toBe(true);
    expect(stroke.actions.editGeometry.enabled).toBe(false);
  });

  it('策略返回完整的动作键，不在当前面的动作保持不可用', () => {
    const policy = paintPolicy(input({ mode: 'edit', editSub: 'bone' }));
    expect(Object.keys(policy.actions).sort()).toEqual([
      'addChild', 'addRoot', 'bind', 'createBoneChain', 'createShape', 'deleteBone',
      'deleteSelection', 'editGeometry', 'editRig', 'enterEdit', 'pose', 'unbind', 'weight',
      'layerAdd', 'layerDup', 'layerDelete', 'layerRename', 'layerVisible', 'layerLock',
    ].sort());
    for (const action of Object.values(policy.actions)) expect(action.enabled).toBeTypeOf('boolean');
  });
});
