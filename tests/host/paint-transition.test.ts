// 状态迁移表：面变化、默认姿态、tab 切换与清场动作；不测 React。
import { describe, expect, it } from 'vitest';
import { paintStateAfter, paintTransition } from '../../host/paint/ops/paint-transition.ts';
import type { PaintState } from '../../host/paint/ops/paint-transition.ts';

const object: PaintState = { mode: 'object', editSub: 'point', skeletonTab: 'tree' };
const shape: PaintState = { mode: 'edit', editSub: 'point', skeletonTab: 'tree' };
const bone: PaintState = { mode: 'edit', editSub: 'bone', skeletonTab: 'tree' };
const tree: PaintState = { mode: 'skeleton', editSub: 'point', skeletonTab: 'tree' };
const pose: PaintState = { mode: 'skeleton', editSub: 'point', skeletonTab: 'pose' };

describe('绘画台状态迁移', () => {
  it('对象进骨架默认姿态；进编辑骨架是 edit + bone', () => {
    const skeleton = paintStateAfter(object, { mode: 'skeleton' });
    expect(skeleton).toEqual({ mode: 'skeleton', editSub: 'point', skeletonTab: 'pose' });

    const editBone = paintStateAfter(object, { mode: 'edit', editSub: 'bone' });
    expect(editBone).toEqual({ mode: 'edit', editSub: 'bone', skeletonTab: 'tree' });
  });

  it('对象进骨架时清实例选择、关创建、选第一根骨、开姿态，并收尾取消引力场', () => {
    const result = paintTransition(object, { mode: 'skeleton' });
    expect(result.effects).toEqual([
      'cancel-pending', 'close-create', 'clear-shape-selection', 'clear-picks', 'clear-weight',
      'select-first-bone', 'reset-pose', 'set-tool-select', 'open-pose', 'cancel-field',
    ]);
  });

  it('进入骨架时可显式开骨架树，而不是姿态', () => {
    const result = paintTransition(object, { mode: 'skeleton', skeletonTab: 'tree' });
    expect(result.state.skeletonTab).toBe('tree');
    expect(result.effects).toContain('open-tree');
    expect(result.effects).not.toContain('open-pose');
  });

  it('骨架内切 tab 只清笔刷、开对应坞，不重置姿态', () => {
    const toTree = paintTransition(pose, { mode: 'skeleton', skeletonTab: 'tree' });
    expect(toTree.effects).toEqual(['clear-weight', 'open-tree', 'cancel-field']);
    const toPose = paintTransition(tree, { mode: 'skeleton', skeletonTab: 'pose' });
    expect(toPose.effects).toEqual(['clear-weight', 'open-pose', 'cancel-field']);
  });

  it('编辑骨架回对象：暂存骨草稿、清骨作用域、开实例坞', () => {
    const result = paintTransition(bone, { mode: 'object' });
    expect(result.state).toEqual({ mode: 'object', editSub: 'bone', skeletonTab: 'tree' });
    expect(result.effects).toEqual([
      'suspend-bone-draft', 'clear-bone-scope', 'clear-edit-selection', 'open-shape', 'cancel-field',
    ]);
  });

  it('编辑几何进编辑骨架：先暂存几何草稿，再捕获骨作用域', () => {
    const result = paintTransition(shape, { mode: 'edit', editSub: 'bone' });
    expect(result.state.editSub).toBe('bone');
    expect(result.effects).toContain('suspend-shape-draft');
    expect(result.effects).toContain('capture-bone-scope');
    expect(result.effects).toContain('open-rig');
  });

  it('编辑骨架回编辑几何：暂存骨草稿、清骨作用域、开编辑坞', () => {
    const result = paintTransition(bone, { mode: 'edit', editSub: 'face' });
    expect(result.state.editSub).toBe('face');
    expect(result.effects).toEqual([
      'suspend-bone-draft', 'clear-bone-scope', 'clear-edit-selection', 'open-edit', 'cancel-field',
    ]);
  });

  it('同面同子态是 no-op，不产生清场动作', () => {
    expect(paintTransition(shape, { mode: 'edit', editSub: 'point' }).effects).toEqual([]);
    expect(paintTransition(tree, { mode: 'skeleton', skeletonTab: 'tree' }).effects).toEqual([]);
    expect(paintTransition(object, { mode: 'object' }).effects).toEqual([]);
  });

  describe('引力场只在编辑 · 点可用', () => {
    it('编辑 · 点切到线带 cancel-field', () => {
      const result = paintTransition(shape, { mode: 'edit', editSub: 'edge' });
      expect(result.effects).toContain('cancel-field');
    });

    it('编辑 · 点切到面带 cancel-field', () => {
      const result = paintTransition(shape, { mode: 'edit', editSub: 'face' });
      expect(result.effects).toContain('cancel-field');
    });

    it('编辑 · 点回对象带 cancel-field', () => {
      const result = paintTransition(shape, { mode: 'object' });
      expect(result.effects).toContain('cancel-field');
    });

    it('编辑 · 点进骨架带 cancel-field', () => {
      const result = paintTransition(shape, { mode: 'skeleton' });
      expect(result.effects).toContain('cancel-field');
    });

    it('对象进编辑 · 点不带 cancel-field', () => {
      const result = paintTransition(object, { mode: 'edit', editSub: 'point' });
      expect(result.effects).not.toContain('cancel-field');
    });

    it('编辑 · 点原地不动是 no-op，effects 为空', () => {
      expect(paintTransition(shape, { mode: 'edit', editSub: 'point' }).effects).toEqual([]);
    });
  });
});
