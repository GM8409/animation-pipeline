// B4b · 摄像编辑落盘（摄像区唯一调 `commitCam` 的地方）
//
// 顺序与 B3c 的 `useEditClip` 一致，理由也一样：
//   1. 用**当前 store 里的 scene** 找 clip，不用组件传进来的旧快照；
//   2. 写盘成功之后才更新 store；
//   3. 用后端写回的文档替换内存（`commitCam` 已校验）。
//
// 唯一的跨区依赖是 `sceneStore`：它是**文档**的唯一内存快照，不是绘画区的会话态。
// 摄像区的会话（t / 选中 key / 拖动）在自己那棵树里，互不可见。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../app/openProject.ts';
import type { CamEdit } from '../commands.ts';
import { camFileOf, commitCam } from '../commit.ts';

export interface CamEditHandle {
  readonly edit: (clipId: string, edit: CamEdit) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useEditCam(): CamEditHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const edit = useCallback(async (clipId: string, edit: CamEdit) => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;

    setBusy(true);
    try {
      const { clip, file } = camFileOf(state.scene, clipId);
      const result = await commitCam(target, file, clip, edit);
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const clips = prev.scene.clips.map((item) => (item.id === result.clip.id ? result.clip : item));
        return { ...prev, scene: { ...prev.scene, clips } };
      });
      setStatus(`已写入 ${file}（${result.ms} ms）`);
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
