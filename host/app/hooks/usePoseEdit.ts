// B7e · 拖骨落盘：与 `useEditClip` / `useInstanceEdit` 同一条链路（patch → 写盘 → 用写回的那份更新内存）
//
// 单独一个 hook 而不塞进 `useEditClip`：拖骨在**没有块**时会新增一块（bid 是新的），
// 坞那条路只改已有块。两种写入的失败文案与撤销边界不同，混在一个出口里日后分不清。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { commitPose } from '../commit.ts';
import { findClip } from '../../lookup.ts';
import type { PoseSet } from '../patch.ts';
import { useSay } from '../status.ts';

export interface PoseHandle {
  /** 一次拖动 = 一条 `/op`：覆盖当前时刻就改块，没有就新建块。失败写进 `status`，不抛。 */
  readonly pose: (clipId: string, set: PoseSet) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function usePoseEdit(): PoseHandle {
  const [say, status] = useSay();
  const [busy, setBusy] = useState(false);

  const pose = useCallback(async (clipId: string, set: PoseSet): Promise<boolean> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;
    const { clip, file } = findClip(state.scene, clipId);

    setBusy(true);
    try {
      const result = await commitPose(target, file, clip, set, state.hashes[file]);
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const clips = prev.scene.clips.map((item) => (item.id === result.clip.id ? result.clip : item));
        return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: result.hash } };
      });
      say(`已写入 ${set.bone} ${Math.round(set.deg)}°（${result.ms} ms）`);
      return true;
    } catch (error) {
      say(`没写进去：${error instanceof Error ? error.message : String(error)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { pose, status, busy };
}
