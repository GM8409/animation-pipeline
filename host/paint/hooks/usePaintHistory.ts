// 撤销 / 重做的分域路由（M0-02）：抄 draw `history.js` 的"按平面分栈"。
//
// 三个平面各管各的账，互不残食：
//   · 编辑态（点 / 边 / 面 / 骨架结构）→ 编辑会话栈（`usePaintDraft` 的 undo/redo），
//     撤销**只退一步、不出编辑、不丢草稿**；
//   · 骨架态（姿态）→ 姿态栈（`usePaintPose`），一次拖拽一步；
//   · 对象态 → 文档栈，只有一级：后端 `proto` 的 `.bak`（draw 那边是整工程快照，
//     我们"完成即写盘"，所以对象态的一步就是"上一次写盘"）。
//
// 与 draw 一致的边界：编辑 / 骨架态栈空了**不**回落到文档栈（draw 里 `popUndo` 空就
// 直接 `logMsg('没有可撤销的步骤')`），否则一次 Ctrl+Z 会把整轮草稿撤成上一次落盘的版本。
// 重做只在编辑 / 骨架态有（文档栈没有 redo，`.bak` 只有一级）。
import { useState } from 'react';
import { useUndo } from '../../app/hooks/useUndo.ts';
import type { PaintMode } from './paint-keys.ts';
import type { PaintDraftHandle } from './usePaintDraft.ts';

interface PoseSteps {
  readonly undoStep: () => boolean;
  readonly redoStep: () => boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

interface DocUndo {
  readonly run: () => void;
  readonly busy: boolean;
}

export interface PaintHistory {
  readonly undo: () => void;
  readonly redo: () => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** 最近一次撤销 / 重做的一句话；没得撤也要有个交代。 */
  readonly status: string | undefined;
}

export function usePaintHistory(mode: PaintMode, draft: PaintDraftHandle, pose: PoseSteps, doc: DocUndo): PaintHistory {
  const [status, setStatus] = useState<string | undefined>(undefined);

  const undo = (): void => {
    if (mode === 'edit') {
      setStatus(draft.undoStep() ? '已撤销一步（编辑会话）' : '没有可撤销的步骤');
      return;
    }
    if (mode === 'skeleton') {
      setStatus(pose.undoStep() ? '已撤销一步（姿态）' : '没有可撤销的步骤');
      return;
    }
    setStatus(undefined);
    doc.run();
  };

  const redo = (): void => {
    if (mode === 'edit') {
      setStatus(draft.redoStep() ? '已重做一步（编辑会话）' : '没有可重做的步骤');
      return;
    }
    if (mode === 'skeleton') {
      setStatus(pose.redoStep() ? '已重做一步（姿态）' : '没有可重做的步骤');
      return;
    }
    setStatus('对象态没有重做：文档层只有一级 .bak');
  };

  const canUndo = mode === 'edit' ? draft.canUndo : mode === 'skeleton' ? pose.canUndo : !doc.busy;
  const canRedo = mode === 'edit' ? draft.canRedo : mode === 'skeleton' ? pose.canRedo : false;
  return { undo, redo, canUndo, canRedo, status };
}

// 文档层撤销：先丢内存草稿，再撤上一份落盘文档（后端 `.bak`，一级），回来清掉可能失效的选中。
//
// 撤销本身仍由 `host/app/hooks/useUndo.ts` 做；这里只补绘画台的一步——草稿不落盘，
// 不能让它挡在撤销前面；撤完骨 / 部件 / 点索引都可能变，统一回对象态重选。
interface Cancellable {
  readonly cancel: () => void;
}

export function usePaintUndo(draft: Cancellable, onReset: () => void) {
  const undo = useUndo();
  const run = (): void => {
    draft.cancel();
    void undo.undo().then((ok) => {
      if (ok) onReset();
    });
  };
  return { run, status: undo.status, busy: undo.busy };
}
