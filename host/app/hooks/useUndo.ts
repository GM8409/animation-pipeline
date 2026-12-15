// B8d2 · 撤销按钮的 hook：一条"宿主"职责——调 `undoLast`、把读回来的 scene 塞进 store、写状态。
//
// 代价写在明处：撤销会重建 `stage`（scene 换了），但**播放头 t 与选中集不动**——
// 它们在 `timelineStore` / 会话里，不随 scene 重读被重置；被撤掉的骨/实例若正被选中，
// `withSelection` 会自己收敛到"没了"。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { UndoError, undoLast } from '../undo.ts';
import { useSay } from '../status.ts';
import { dismissError, publishError } from '../../error-bus.ts';

export interface UndoHandle {
  /** 撤上一次写盘。没有可撤的、后端 400、读回失败都写进 `status`，不抛。 */
  readonly undo: () => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useUndo(): UndoHandle {
  const [say, status] = useSay();
  const [busy, setBusy] = useState(false);

  const undo = useCallback(async (): Promise<boolean> => {
    const state = sceneStore.get();
    const target = state.root === null ? null : targetOf(state.root);
    if (target === null) return false;

    setBusy(true);
    const started = Date.now();
    try {
      const loaded = await undoLast(target);
      sceneStore.set((prev) => ({ ...prev, scene: loaded.scene, hashes: loaded.hashes }));
      dismissError();
      say(`已撤销上一版（${Date.now() - started} ms）`);
      return true;
    } catch (error) {
      const message =
        error instanceof UndoError ? error.message : `没撤成：${error instanceof Error ? error.message : String(error)}`;
      say(message);
      publishError(message, () => void undo());
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { undo, status, busy };
}
