// 编辑会话栈的纯逻辑（M0-02）：进 / 退 / 重做只搬整份原型，不碰 React、不碰指针。
//
// 抄 draw `history.js` 里挂在实例草稿上的 `d.undo` / `d.redo`：
// 每次落草稿前把上一份压进 `undo`，`redo` 在产生新改动时清空；深度封顶 `UNDO_MAX`。
// 单独成文件是为了让"栈的行为"能不挂 React 直接测（`tests/host/paint-draft-stack.test.ts`）。
import type { Prototype } from '../../../contract/schema/prototype.ts';

/** 一步一层的历史深度（draw `UNDO_MAX`）：只想回退几步，不做无限历史。 */
export const UNDO_MAX = 50;

export interface PaintDraft {
  /** 进编辑那一刻的已提交版本：撤销回到它就算"干净"。 */
  readonly base: Prototype;
  readonly proto: Prototype;
  readonly undo: readonly Prototype[];
  readonly redo: readonly Prototype[];
}

export function newDraft(base: Prototype): PaintDraft {
  return { base, proto: base, undo: [], redo: [] };
}

/** 落一步新改动：上一份进 `undo`，重做清空。 */
export function pushStep(draft: PaintDraft, proto: Prototype): PaintDraft {
  const undo = [...draft.undo, draft.proto];
  return { ...draft, proto, undo: undo.length > UNDO_MAX ? undo.slice(-UNDO_MAX) : undo, redo: [] };
}

/** 同一次会话里改一版（draw `filletState` 的 reuse）：替换栈顶那一份，不再压新步。
 *  拖滑块每帧都算一次，但撤销只要一步——这就是"实时预览 + 一步撤销"的做法。 */
export function replaceStep(draft: PaintDraft, proto: Prototype): PaintDraft {
  return { ...draft, proto, redo: [] };
}

/** 退一步：当前进 `redo`；没得退返回 `null`（调用方据此报"没有可撤销的步骤"）。 */
export function stepBack(draft: PaintDraft): PaintDraft | null {
  if (draft.undo.length === 0) return null;
  return { ...draft, proto: draft.undo[draft.undo.length - 1]!, undo: draft.undo.slice(0, -1), redo: [...draft.redo, draft.proto] };
}

export function stepForward(draft: PaintDraft): PaintDraft | null {
  if (draft.redo.length === 0) return null;
  return { ...draft, proto: draft.redo[draft.redo.length - 1]!, undo: [...draft.undo, draft.proto], redo: draft.redo.slice(0, -1) };
}

/** 干净 = 当前就是进编辑那一刻的那一份（撤销回到底会拿到同一个引用）。 */
export function isDirty(draft: PaintDraft): boolean {
  return draft.proto !== draft.base;
}
