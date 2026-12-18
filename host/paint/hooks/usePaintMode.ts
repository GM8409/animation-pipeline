// 绘画台状态轴：把 mode / editSub / skeletonTab 交给 paintTransition，执行基础 effects。
//
// 只做“状态 + 清场 + 选第一根骨”；草稿由 usePaintDraft 自动持有，坞的显隐由 mode 派生。
import { useState } from 'react';
import type { PaintMode, PaintSkeletonTab } from '../ops/paint-policy.ts';
import type { PaintEditSub } from '../canvas/paint-points.ts';
import { paintTransition } from '../ops/paint-transition.ts';
import type { PaintEffect, PaintState, PaintTransitionTarget } from '../ops/paint-transition.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';

export interface PaintModeHandle {
  readonly mode: PaintMode;
  readonly editSub: PaintEditSub;
  readonly skeletonTab: PaintSkeletonTab;
  readonly setMode: (next: PaintMode) => void;
  readonly setEditSub: (next: PaintEditSub) => void;
  readonly setSkeletonTab: (next: PaintSkeletonTab) => void;
}

interface PaintModeOptions {
  readonly tree: readonly { readonly id: string }[];
  readonly bone: string | null;
  /** 当前选中的实例（点 / 线 / 面只能基于实例编辑，骨架编辑态没有实例选中）。 */
  readonly part: string | null;
  /** 被拒绝的切换给一条日志提示（对齐 draw setSub 的 logMsg）。 */
  readonly say: (message: string, bad?: boolean) => void;
  /** 骨架行眼睛是否显示：隐藏时选中骨也不进编辑 · 骨（draw `editView` 同口径）。 */
  readonly bonesVisible: boolean;
  readonly setBone: (bone: string | null) => void;
  readonly clearPart: () => void;
  readonly clearEditSelection: () => void;
  readonly cancelPending: () => void;
  readonly cancelBoneChain: () => void;
  readonly setCreateTool: (tool: PaintCreateTool | null) => void;
  readonly resetPose: () => void;
  readonly setFieldOn: (on: boolean) => void;
}

function runEffect(effect: PaintEffect, opt: PaintModeOptions): void {
  if (effect === 'cancel-pending') {
    opt.cancelPending();
    opt.cancelBoneChain();
  } else if (effect === 'close-create' || effect === 'set-tool-select') {
    opt.setCreateTool(null);
  } else if (effect === 'clear-shape-selection') {
    opt.clearPart();
  } else if (effect === 'clear-edit-selection' || effect === 'clear-picks') {
    opt.clearEditSelection();
  } else if (effect === 'select-first-bone') {
    const first = opt.tree[0];
    if (opt.bone === null && first !== undefined) opt.setBone(first.id);
  } else if (effect === 'reset-pose') {
    opt.resetPose();
  } else if (effect === 'cancel-field') {
    opt.setFieldOn(false);
  }
}

export function usePaintMode(opt: PaintModeOptions): PaintModeHandle {
  const [state, setState] = useState<PaintState>({ mode: 'object', editSub: 'point', skeletonTab: 'pose' });
  const go = (target: PaintTransitionTarget): void => {
    // 对齐 draw setSub：编辑 · 骨架不直接切到点 / 线 / 面。
    // 进入骨架编辑时实例选择已清空（同 draw enterEditBone → clearShapeSelection），
    // 没有当前几何实例就切过去会丢掉骨树作用域、把别的实例漏进编辑态。
    if (state.mode === 'edit' && state.editSub === 'bone'
      && target.mode === 'edit' && target.editSub !== 'bone' && opt.part === null) {
      opt.say('先选中一个几何实例，再切换点 / 线 / 面编辑', true);
      return;
    }
    const result = paintTransition(state, target);
    if (result.effects.length === 0) return;
    setState(result.state);
    for (const effect of result.effects) runEffect(effect, opt);
  };
  /** 进编辑的目标子态：选中有效骨（还在骨架里且骨架可见）→ 编辑 · 骨；否则回点（draw `editView`）。 */
  const editTarget = (): PaintTransitionTarget => {
    const boneValid = opt.bone !== null && opt.bonesVisible !== false && opt.tree.some((item) => item.id === opt.bone);
    return boneValid ? { mode: 'edit', editSub: 'bone' } : { mode: 'edit', editSub: 'point' };
  };
  return {
    mode: state.mode,
    editSub: state.editSub,
    skeletonTab: state.skeletonTab,
    setMode: (next) => go(next === 'skeleton'
      ? { mode: 'skeleton' }
      : (next === 'edit' ? editTarget() : { mode: 'object' })),
    setEditSub: (next) => go({ mode: 'edit', editSub: next }),
    setSkeletonTab: (next) => {
      if (state.mode === 'skeleton') go({ mode: 'skeleton', skeletonTab: next });
    },
  };
}
