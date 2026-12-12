// 绘画台的编辑事务：进编辑备草稿，完成才写盘，取消回滚；离开编辑不丢草稿。
//
// 语义对齐 draw 的 `draft.js:32-85` / `edit.js:50-112`：
// - 编辑态的点 / 边 / 面改动只落这份草稿，`proto.json` 一个字节都不动；
// - `完成` 把整份草稿交给 `useBoneEdit.write` 一次提交；`取消` 丢草稿回已提交版本；
// - 切到对象 / 骨架不清草稿，再回同一份素材接着改（draw 的 `work`）。
import { useEffect, useState } from 'react';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { editBoneOf } from '../../runtime/bones.ts';
import type { BoneEdit } from '../../runtime/bones.ts';
import type { BoneEditHandle } from '../app/hooks/useBoneEdit.ts';

/** 编辑事务只认当前素材与它的已提交版本；骨树 / 尺寸仍归 `paintScene`。 */
interface DraftBase {
  readonly current: string | null;
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
}

interface PaintDraft {
  readonly proto: Prototype;
  readonly dirty: boolean;
}

export interface PaintDraftHandle {
  /** 编辑态要画的草稿；不在编辑或没草稿时是 `null`。 */
  readonly proto: Prototype | null;
  readonly edit: BoneEditHandle['edit'];
  readonly dirty: boolean;
  readonly status: string | undefined;
  readonly commit: () => void;
  readonly cancel: () => void;
  /** 丢掉当前素材的未提交草稿（例如骨架态刚写了一条根骨，草稿已过期）。 */
  readonly reset: () => void;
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
    setDrafts((prev) => {
      if (prev[id] !== undefined) return prev;
      return { ...prev, [id]: { proto: JSON.parse(JSON.stringify(found.proto)) as Prototype, dirty: false } };
    });
  }, [mode, id, base.found]);

  /** 编辑态的改动只落草稿；对象 / 骨架态照旧一步一写。 */
  const edit = (target: string, change: BoneEdit): Promise<boolean> => {
    if (mode !== 'edit') return bones.edit(target, change);
    const heldNow = drafts[target];
    if (heldNow === undefined) return Promise.resolve(false);
    try {
      const out = editBoneOf(heldNow.proto, change);
      if (out === null) return Promise.resolve(false);
      setStatus(undefined);
      setDrafts((prev) => {
        const item = prev[target];
        if (item === undefined) return prev;
        return { ...prev, [target]: { proto: out.proto, dirty: true } };
      });
      return Promise.resolve(true);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      return Promise.resolve(false);
    }
  };

  const commit = (): void => {
    if (id === null) return;
    const heldNow = drafts[id];
    if (heldNow === undefined) return;
    void bones.write(id, heldNow.proto).then((ok) => {
      if (!ok) return;
      setStatus(undefined);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      onExit();
    });
  };

  const cancel = (): void => {
    if (id === null) return;
    setStatus(undefined);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onExit();
  };

  const reset = (): void => {
    if (id === null) return; setStatus(undefined);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  return { proto: held?.proto ?? null, edit, dirty: held?.dirty ?? false, status, commit, cancel, reset };
}
