// B7j · 改结构落盘：骨长 / 加子骨 / 绑部件写的是 proto.json，不是 clip
//
// 与四个 clip hook 的差别只在"写哪份文件"：这里按 `path` 找原型、改完整份递回 `postDoc`，
// 写回的那份替换 `scene.prototypes` 里的同一项。**不重载整个工程**——重载会把姿态、播放头
// 一起打回起点，改一根骨长不该有这种副作用。
import { useCallback, useState } from 'react';
import { sceneStore } from '../state.ts';
import { targetOf } from '../openProject.ts';
import { commitProto } from '../commit-proto.ts';
import { findProto } from '../lookup.ts';
import { editBoneOf } from '../../../runtime/bones.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';

export interface BoneEditHandle {
  /** 改一根骨的结构。原型不是 fig 或找不到文件时返回 false，理由写进 `status`。 */
  readonly edit: (kind: string, change: BoneEdit) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useBoneEdit(): BoneEditHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const edit = useCallback(async (kind: string, change: BoneEdit): Promise<boolean> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;
    const found = findProto(state.scene, kind);
    if (found === null) {
      setStatus(`工程里没有原型 "${kind}"：原型表与磁盘不同步，先重开工程`);
      return false;
    }
    const out = editBoneOf(found.proto, change);
    if (out === null) {
      setStatus(`${kind} 不是 fig 原型：没有骨可改`);
      return false;
    }

    setBusy(true);
    try {
      const result = await commitProto(target, found.path, out.proto, state.hashes[found.path]);
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const prototypes = prev.scene.prototypes.map((item) =>
          item.kind === kind ? result.proto : item,
        );
        return {
          ...prev,
          scene: { ...prev.scene, prototypes },
          hashes: { ...prev.hashes, [found.path]: result.hash },
        };
      });
      setStatus(
        change.k === 'len'
          ? `已改 ${change.bone} 长度 → ${change.len}（${result.ms} ms）`
          : change.k === 'parent'
            ? `已把 ${change.bone} 挂到 ${change.parent ?? '根'}（世界位置没动，${result.ms} ms）`
            : change.k === 'end'
              ? `已改 ${change.bone}：长 ${Math.round(change.len)}、朝 ${Math.round(change.worldAng)}°（${result.ms} ms）`
              : change.k === 'delete'
                ? `已删骨 ${change.bone}（${result.ms} ms）`
                : change.k === 'bone'
                  ? change.bone === null
                    ? `已把部件 ${change.part} 解绑成无骨（几何没动，${result.ms} ms）`
                    : `已把部件 ${change.part} 绑到 ${change.bone}（几何没动，${result.ms} ms）`
                  : `已加骨 ${out.bone}（挂在 ${change.parent} 下，${result.ms} ms）`,
      );
      return true;
    } catch (error) {
      setStatus(`没写进去：${error instanceof Error ? error.message : String(error)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { edit, status, busy };
}
