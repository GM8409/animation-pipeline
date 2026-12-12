// B3c · 编辑一条行为并落盘（壳里唯一调 `commitBehavior` 的地方）
//
// 三件事按顺序，顺序错了会留下"看起来改了"的假象：
//   1. 用**当前 store 里的 scene** 找 clip（不是坞传进来的旧快照）；
//   2. 写盘成功之后才更新 store——先改内存再写盘，写失败时屏幕上已经变了；
//   3. 用后端写回的文档替换内存（`commitBehavior` 已经校验过），不是本地 patch 的结果。
import { useCallback, useState } from 'react';
import { sceneStore } from '../state.ts';
import { targetOf } from '../openProject.ts';
import { commitBehavior, commitClearPose } from '../commit.ts';
import { findClip } from '../lookup.ts';
import type { BehaviorPatch } from '../patch.ts';

export interface EditHandle {
  /** 改一条行为的 `at` / `dur`。失败不抛，写进 `status`（坞只显示）。 */
  readonly edit: (clipId: string, bid: string, patch: BehaviorPatch) => Promise<void>;
  /** 复位姿态（F7）：删掉这一段全部 `pose:<骨>`。返回删了几块（0 = 没写盘）。 */
  readonly clearPose: (clipId: string) => Promise<number>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useEditClip(): EditHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const clearPose = useCallback(async (clipId: string): Promise<number> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return 0;
    const target = targetOf(state.root);
    if (target === null) return 0;

    setBusy(true);
    try {
      const { clip, file } = findClip(state.scene, clipId);
      const result = await commitClearPose(target, file, clip, state.hashes[file]);
      if (result.written === null) {
        setStatus('这一段本来就没有姿态块：什么都没写');
        return 0;
      }
      const written = result.written;
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const clips = prev.scene.clips.map((item) => (item.id === written.clip.id ? written.clip : item));
        return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: written.hash } };
      });
      setStatus(`已复位姿态：删掉 ${result.removed} 块（${written.ms} ms）`);
      return result.removed;
    } catch (error) {
      setStatus(`没写进去：${error instanceof Error ? error.message : String(error)}`);
      return 0;
    } finally {
      setBusy(false);
    }
  }, []);

  const edit = useCallback(async (clipId: string, bid: string, patch: BehaviorPatch) => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return;
    const target = targetOf(state.root);
    if (target === null) return;

    setBusy(true);
    try {
      const { clip, file } = findClip(state.scene, clipId);
      // `base` = 上次读到的版本：别处改过这份文件就 409，不覆盖别人的改动（B7h）。
      const result = await commitBehavior(target, file, clip, bid, patch, state.hashes[file]);
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const clips = prev.scene.clips.map((item) => (item.id === result.clip.id ? result.clip : item));
        return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: result.hash } };
      });
      setStatus(`已写入 ${file}（${result.ms} ms）`);
    } catch (error) {
      setStatus(`没写进去：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  return { edit, clearPose, status, busy };
}
