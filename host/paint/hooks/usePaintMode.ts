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
  readonly setBone: (bone: string | null) => void;
  readonly clearPart: () => void;
  readonly clearEditSelection: () => void;
  readonly cancelPending: () => void;
  readonly cancelBoneChain: () => void;
  readonly setCreateTool: (tool: PaintCreateTool | null) => void;
  readonly resetPose: () => void;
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
  }
}

export function usePaintMode(opt: PaintModeOptions): PaintModeHandle {
  const [state, setState] = useState<PaintState>({ mode: 'object', editSub: 'point', skeletonTab: 'pose' });
  const go = (target: PaintTransitionTarget): void => {
    const result = paintTransition(state, target);
    if (result.effects.length === 0) return;
    setState(result.state);
    for (const effect of result.effects) runEffect(effect, opt);
  };
  return {
    mode: state.mode,
    editSub: state.editSub,
    skeletonTab: state.skeletonTab,
    setMode: (next) => go(next === 'skeleton'
      ? { mode: 'skeleton' }
      : (next === 'edit' ? { mode: 'edit', editSub: 'point' } : { mode: 'object' })),
    setEditSub: (next) => go({ mode: 'edit', editSub: next }),
    setSkeletonTab: (next) => {
      if (state.mode === 'skeleton') go({ mode: 'skeleton', skeletonTab: next });
    },
  };
}
