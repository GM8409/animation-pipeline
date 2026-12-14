// B6b · 拖完之后的那一次写盘（与 `useEditClip` 同构，只是"改什么"从时间参数换成位移）
//
// 顺序照抄 B3c 的三条（写盘成功才更新 store、用后端写回的那份替换内存）：
// 反过来做会留下一份"看起来刚拖过"的假文档。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { setMoveStatus } from '../state.ts';
import { targetOf } from '../../open-project.ts';
import { commitInstance } from '../commit.ts';
import { findClip } from '../../lookup.ts';
import type { MoveDelta } from '../patch.ts';

export interface MoveHandle {
  /** 一次拖动 = 一次写盘。失败不抛，写进 `status`（壳只显示）。 */
  readonly move: (clipId: string, ids: readonly string[], delta: MoveDelta) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useMoveInstance(): MoveHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const move = useCallback(async (clipId: string, ids: readonly string[], delta: MoveDelta) => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;

    // 用 store 里的最新 scene 找文件：拖的过程中可能有别的写盘刚回来。
    const { clip, file } = findClip(state.scene, clipId);
    setBusy(true);
    try {
      const result = await commitInstance(target, file, clip, ids, delta, state.hashes[file]);
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const clips = prev.scene.clips.map((item) => (item.id === result.clip.id ? result.clip : item));
        return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: result.hash } };
      });
      setStatus(`已平移 ${ids.length} 个 · 写入 ${file}（${result.ms} ms）`);
      setMoveStatus(`已平移 ${ids.length} 个（${result.ms} ms）`);
      return true;
    } catch (error) {
      const why = `没写进去：${error instanceof Error ? error.message : String(error)}`;
      setStatus(why);
      // 工具栏在另一个组件里，看不到这份 hook 的 status：拖失败必须也落到小 store，
      // 否则"拖了一下没反应"就成了静默失败（本段没块的实例、0 位移都会走到这里）。
      setMoveStatus(why);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { move, status, busy };
}

