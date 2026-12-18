// 绘画台的编辑事务：进编辑备草稿，完成才写盘，取消回滚；离开编辑不丢草稿。
//
// 语义对齐 draw 的 `draft.js:32-85` / `edit.js:50-112` / `history.js`：
// - 编辑态的点 / 边 / 面改动只落这份草稿，`proto.json` 一个字节都不动；
// - `完成` 把整份草稿交给 `useBoneEdit.write` 一次提交；`取消` 丢草稿回已提交版本；
// - 切到对象 / 骨架不清草稿，再回同一份素材接着改（draw 的 `work`）。
//
// 会话内撤销 / 重做（M0-02）：栈的搬运在 `paint-draft-stack.ts`（纯函数），这里只管
// 哪个素材的草稿、什么时候落 / 提交 / 丢。编辑态 Ctrl+Z 只退一步，**不退出编辑**。
import { useEffect, useRef, useState } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { editBoneOf } from '../../../runtime/bones.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { BoneEditHandle } from './useBoneEdit.ts';
import { isDirty, newDraft, pushStep, replaceStep, stepBack, stepForward } from '../ops/paint-draft-stack.ts';
import type { PaintDraft } from '../ops/paint-draft-stack.ts';

/** 编辑事务只认当前素材与它的已提交版本；骨树 / 尺寸仍归 `paintScene`。 */
interface DraftBase {
  readonly current: string | null;
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
}

export interface PaintDraftHandle {
  /** 编辑态要画的草稿；不在编辑或没草稿时是 `null`。 */
  readonly proto: Prototype | null;
  readonly edit: BoneEditHandle['edit'];
  /** 同 `edit`，但把新部件 / 新骨的 id 交回（拆面要改选中）。 */
  readonly editResult: BoneEditHandle['editResult'];
  /** 同 `edit`，但同一 `session` 内的连续改动只占一步撤销（拖滑块每帧改一次，撤销回会话起点）。 */
  readonly editLive: (target: string, change: BoneEdit, session: string) => Promise<boolean>;
  /** 结束实时会话（draw 的「应用」）：下一次改动从当前几何重新起手，可叠加第二刀。 */
  readonly endLive: () => void;
  /** 放弃实时会话（「取消」）：整段会话还原到改之前，草稿栈也不留这一手。 */
  readonly cancelLive: () => boolean;
  readonly dirty: boolean;
  /** 当前素材的草稿是否存在且改过（不论此刻在哪个模式）：切模式判断"要不要恢复编辑视角"。 */
  readonly heldDirty: boolean;
  readonly status: string | undefined;
  readonly commit: () => void;
  readonly cancel: () => void;
  /** 丢掉当前素材的未提交草稿（例如骨架态刚写了一条根骨，草稿已过期）。 */
  readonly reset: () => void;
  /** 会话内退一步；编辑态之外或没得退返回 `false`。 */
  readonly undoStep: () => boolean;
  readonly redoStep: () => boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/** 草稿的四处写入：落一步 / 提交 / 取消 / 丢弃。抽出来只为压 80 行的函数硬线。 */
function useDraftWrites(
  id: string | null,
  drafts: Record<string, PaintDraft>,
  replace: (target: string, next: PaintDraft | null) => void,
  mode: 'object' | 'edit' | 'skeleton',
  bones: BoneEditHandle,
  onExit: () => void,
  setStatus: (next: string | undefined) => void,
  live: { current: { target: string; session: string; before: PaintDraft } | null },
): Pick<PaintDraftHandle, 'edit' | 'editResult' | 'editLive' | 'endLive' | 'cancelLive' | 'commit' | 'cancel' | 'reset'> {
  /** 编辑态的改动只落草稿；对象 / 骨架态照旧一步一写。 */
  const edit = (target: string, change: BoneEdit): Promise<boolean> => {
    if (mode !== 'edit') return bones.edit(target, change);
    const heldNow = drafts[target];
    if (heldNow === undefined) return Promise.resolve(false);
    try {
      const out = editBoneOf(heldNow.proto, change);
      if (out === null) return Promise.resolve(false);
      setStatus(undefined);
      live.current = null;
      replace(target, pushStep(heldNow, out.proto));
      return Promise.resolve(true);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      return Promise.resolve(false);
    }
  };

  /** 同 `edit`，但把解释器交回的选中 id 带出来（拆面后要选新部件）。 */
  const editResult: BoneEditHandle['editResult'] = (target, change) => {
    if (mode !== 'edit') return bones.editResult(target, change);
    const heldNow = drafts[target];
    if (heldNow === undefined) return Promise.resolve({ ok: false, bone: null });
    try {
      const out = editBoneOf(heldNow.proto, change);
      if (out === null) return Promise.resolve({ ok: false, bone: null });
      setStatus(undefined);
      live.current = null;
      replace(target, pushStep(heldNow, out.proto));
      return Promise.resolve({ ok: true, bone: out.bone, ...(out.select === undefined ? {} : { select: out.select }) });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      return Promise.resolve({ ok: false, bone: null });
    }
  };

  /** 会话内的实时改动：换会话才压新步，同一会话替换栈顶（draw `filletState` 的 reuse）。 */
  const editLive = (target: string, change: BoneEdit, session: string): Promise<boolean> => {
    if (mode !== 'edit') return bones.edit(target, change);
    const heldNow = drafts[target];
    if (heldNow === undefined) return Promise.resolve(false);
    try {
      const out = editBoneOf(heldNow.proto, change);
      if (out === null) return Promise.resolve(false);
      setStatus(undefined);
      const cont = live.current !== null && live.current.target === target && live.current.session === session;
      if (!cont) live.current = { target, session, before: heldNow };
      replace(target, cont ? replaceStep(heldNow, out.proto) : pushStep(heldNow, out.proto));
      return Promise.resolve(true);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      return Promise.resolve(false);
    }
  };

  const endLive = (): void => {
    live.current = null;
  };

  /** 取消正在进行的实时会话：把草稿整份换回会话开始前那份（含撤销栈与重做栈）。 */
  const cancelLive = (): boolean => {
    const active = live.current;
    if (active === null) return false;
    live.current = null;
    if (id === null || active.target !== id) return false;
    setStatus(undefined);
    replace(id, active.before);
    return true;
  };

  const commit = (): void => {
    live.current = null;
    if (id === null) return;
    const heldNow = drafts[id];
    if (heldNow === undefined) return;
    void bones.write(id, heldNow.proto).then((ok) => {
      if (!ok) return;
      setStatus(undefined);
      replace(id, null);
      onExit();
    });
  };

  const cancel = (): void => {
    live.current = null;
    if (id === null) return;
    setStatus(undefined);
    replace(id, null);
    onExit();
  };

  const reset = (): void => {
    live.current = null;
    if (id === null) return;
    setStatus(undefined);
    replace(id, null);
  };

  return { edit, editResult, editLive, endLive, cancelLive, commit, cancel, reset };
}

export function usePaintDraft(
  base: DraftBase,
  mode: 'object' | 'edit' | 'skeleton',
  bones: BoneEditHandle,
  onExit: () => void,
): PaintDraftHandle {
  const [drafts, setDrafts] = useState<Record<string, PaintDraft>>({});
  const [status, setStatus] = useState<string | undefined>(undefined);
  const id = base.current;
  const held = mode === 'edit' && id !== null ? drafts[id] : undefined;

  /** 进编辑（或换素材后仍在编辑）先备一份草稿；已有草稿就接着上次的改动。 */
  useEffect(() => {
    const found = base.found;
    if (mode !== 'edit' || id === null || found === null) return;
    setDrafts((prev) => (prev[id] !== undefined ? prev : { ...prev, [id]: newDraft(found.proto) }));
  }, [mode, id, base.found]);

  /** 只替换某个素材的草稿：`null` = 把这格删掉（提交 / 取消 / 过期）。 */
  const replace = (target: string, next: PaintDraft | null): void => {
    setDrafts((prev) => {
      const out = { ...prev };
      if (next === null) delete out[target];
      else out[target] = next;
      return out;
    });
  };

  const live = useRef<{ target: string; session: string; before: PaintDraft } | null>(null);
  const writes = useDraftWrites(id, drafts, replace, mode, bones, onExit, setStatus, live);

  /** 退一步：当前草稿进 `redo`，上一份回到 `proto`；不清草稿、不离开编辑。 */
  const undoStep = (): boolean => {
    if (id === null || held === undefined) return false;
    const next = stepBack(held);
    if (next === null) return false;
    setStatus(undefined);
    replace(id, next);
    return true;
  };

  const redoStep = (): boolean => {
    if (id === null || held === undefined) return false;
    const next = stepForward(held);
    if (next === null) return false;
    setStatus(undefined);
    replace(id, next);
    return true;
  };

  return {
    proto: held?.proto ?? null,
    ...writes,
    dirty: held !== undefined && isDirty(held),
    heldDirty: id !== null && drafts[id] !== undefined && isDirty(drafts[id]),
    status,
    undoStep,
    redoStep,
    canUndo: held !== undefined && held.undo.length > 0,
    canRedo: held !== undefined && held.redo.length > 0,
  };
}
