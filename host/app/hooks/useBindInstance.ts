// B8c2 · 绑定落盘：点画布上的实例 → 一条 `/op` 改 `appear.params.binds`
//
// 与 `usePoseEdit` / `useInstanceEdit` 同一条链路（patch → 写盘 → 用写回的那份更新内存）。
// 单独一个 hook 的理由：绑定的"目标"是**一组实例**（组要整组绑，draw 的
// `test_bind_pick_on_group_binds_all_members`），而别的 hook 都是一个实例或一个块。
import { useCallback, useState } from 'react';
import { sceneStore } from '../state.ts';
import { targetOf } from '../openProject.ts';
import { commitBind } from '../commit.ts';
import { findClip } from '../lookup.ts';
import { bindsOf } from '../patch-bind.ts';

export interface BindHandle {
  /** 一次点击 = 一条 `/op`；`bones` 空数组 = 解绑。失败写进 `status`，不抛。 */
  readonly bind: (clipId: string, ids: readonly string[], bones: readonly string[]) => Promise<boolean>;
  /** 摘掉一根（`bone` 为 null = 全解）：抄 draw 的 `#unbindBtn` 与逐行解绑。 */
  readonly unbind: (clipId: string, id: string, bone: string | null) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useBindInstance(): BindHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const bind = useCallback(
    async (clipId: string, ids: readonly string[], bones: readonly string[]): Promise<boolean> => {
      const state = sceneStore.get();
      if (state.scene === null || state.root === null) return false;
      const target = targetOf(state.root);
      if (target === null) return false;
      // 段：绑定落在"此刻播放头所在的段"（调用方就是拿 `clipAt(stage, t)` 算的）。
      const { clip, file } = findClip(state.scene, clipId);

      setBusy(true);
      try {
        const result = await commitBind(target, file, clip, ids, bones, state.hashes[file]);
        sceneStore.set((prev) => {
          if (prev.scene === null) return prev;
          const clips = prev.scene.clips.map((item) => (item.id === result.clip.id ? result.clip : item));
          return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: result.hash } };
        });
        const what = bones.length === 0 ? '解绑' : `绑到 ${bones.join(' + ')}`;
        setStatus(`已把 ${ids.join('、')} ${what}（${result.ms} ms）`);
        return true;
      } catch (error) {
        setStatus(`没绑上：${error instanceof Error ? error.message : String(error)}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  /**
   * 摘一根骨（B8c4）：`bone === null` = 全解（draw 的 `#unbindBtn`）。
   * 读"现在绑着什么"用**当前**那份 clip，不用调用点的快照——连点两下时后者已经过期。
   */
  const unbind = useCallback(
    async (clipId: string, id: string, bone: string | null): Promise<boolean> => {
      const scene = sceneStore.get().scene;
      if (scene === null) return false;
      const { clip } = findClip(scene, clipId);
      const rest = bone === null ? [] : bindsOf(clip, id).filter((item) => item !== bone);
      return await bind(clipId, [id], rest);
    },
    [bind],
  );

  return { bind, unbind, status, busy };
}