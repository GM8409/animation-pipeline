// 绘画台状态迁移表：draw 的 setMode / setSub / setSkeletonTab 收在这里。
//
// 纯函数：只算“从哪个面到哪个面”和需要执行的清场 / 开坞动作；
// 真正的 React 状态、草稿、坞由调用方按 effects 执行。这里不读 store。
import type { PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintMode, PaintSkeletonTab } from './paint-policy.ts';

export interface PaintState {
  readonly mode: PaintMode;
  readonly editSub: PaintEditSub;
  readonly skeletonTab: PaintSkeletonTab;
}

export type PaintTransitionTarget =
  | { readonly mode: 'object' }
  | { readonly mode: 'edit'; readonly editSub: PaintEditSub }
  | { readonly mode: 'skeleton'; readonly skeletonTab?: PaintSkeletonTab };

export type PaintEffect =
  | 'cancel-pending'
  | 'close-create'
  | 'clear-shape-selection'
  | 'clear-edit-selection'
  | 'clear-picks'
  | 'clear-weight'
  | 'suspend-shape-draft'
  | 'suspend-bone-draft'
  | 'capture-bone-scope'
  | 'clear-bone-scope'
  | 'select-first-bone'
  | 'reset-pose'
  | 'set-tool-select'
  | 'open-shape'
  | 'open-edit'
  | 'open-rig'
  | 'open-tree'
  | 'open-pose'
  | 'cancel-field';

export interface PaintTransition {
  readonly state: PaintState;
  readonly effects: readonly PaintEffect[];
}

function isShape(state: PaintState): boolean {
  return state.mode === 'edit' && state.editSub !== 'bone';
}

function isBone(state: PaintState): boolean {
  return state.mode === 'edit' && state.editSub === 'bone';
}

function isSkeleton(state: PaintState): boolean {
  return state.mode === 'skeleton';
}

/** 目标状态；进入骨架时默认姿态，骨架内切 tab 时保留/覆盖。 */
export function paintStateAfter(from: PaintState, target: PaintTransitionTarget): PaintState {
  if (target.mode === 'object') return { ...from, mode: 'object' };
  if (target.mode === 'edit') return { ...from, mode: 'edit', editSub: target.editSub };
  return {
    ...from,
    mode: 'skeleton',
    skeletonTab: target.skeletonTab ?? (from.mode === 'skeleton' ? from.skeletonTab : 'pose'),
  };
}

function skeletonEffects(from: PaintState, target: PaintState, effects: PaintEffect[]): void {
  const tabChanged = from.mode === 'skeleton' && from.skeletonTab !== target.skeletonTab;
  if (tabChanged) {
    effects.push('clear-weight');
    effects.push(target.skeletonTab === 'pose' ? 'open-pose' : 'open-tree');
    return;
  }
  effects.push(
    'cancel-pending',
    'close-create',
    'clear-shape-selection',
    'clear-picks',
    'clear-weight',
    'select-first-bone',
    'reset-pose',
    'set-tool-select',
    target.skeletonTab === 'pose' ? 'open-pose' : 'open-tree',
  );
}

function boneEffects(from: PaintState, effects: PaintEffect[]): void {
  if (isShape(from)) effects.push('suspend-shape-draft');
  effects.push(
    'cancel-pending',
    'close-create',
    'clear-shape-selection',
    'clear-picks',
    'clear-weight',
    'capture-bone-scope',
    'select-first-bone',
    'reset-pose',
    'set-tool-select',
    'open-rig',
  );
}

function shapeEffects(from: PaintState, target: PaintState, effects: PaintEffect[]): void {
  if (isBone(from)) {
    effects.push('suspend-bone-draft', 'clear-bone-scope');
  }
  if (from.mode === 'edit' && from.editSub !== target.editSub) effects.push('clear-edit-selection');
  effects.push('open-edit');
}

/** 迁移表：只保留 draw 迁移时真正会发生的清场与开坞。 */
export function paintTransition(from: PaintState, target: PaintTransitionTarget): PaintTransition {
  const next = paintStateAfter(from, target);
  if (from.mode === next.mode && from.editSub === next.editSub && from.skeletonTab === next.skeletonTab) {
    return { state: next, effects: [] };
  }
  const effects: PaintEffect[] = [];
  if (next.mode === 'skeleton') skeletonEffects(from, next, effects);
  else if (isBone(next)) boneEffects(from, effects);
  else if (next.mode === 'edit') shapeEffects(from, next, effects);
  else {
    if (isShape(from)) effects.push('suspend-shape-draft');
    if (isBone(from)) effects.push('suspend-bone-draft', 'clear-bone-scope');
    if (isSkeleton(from)) effects.push('reset-pose');
    effects.push('clear-edit-selection', 'open-shape');
  }
  // 引力场只在「编辑 · 点」允许：任何离开该面的迁移都收尾取消；进点态 / 同面 no-op 不动它。
  if (!(next.mode === 'edit' && next.editSub === 'point')) effects.push('cancel-field');
  return { state: next, effects };
}
