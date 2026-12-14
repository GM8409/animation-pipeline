// B3b · 打开工程：读 `/scene` 并写 `sceneStore`
//
// **依赖 `root` 参数**（d 段改的）：路径面板打开一个工程时只是 `sceneStore.set(root)`，
// 真正去读 `/scene` 的是这条 effect——否则"打开"这个动作要自己再写一遍加载逻辑（含四态、
// 含错误拼装），那就是第二份真理。
//
// 逻辑没改——四态（no-root / loading / error / ready）仍然由壳按 store 渲染。
import { useEffect } from 'react';
import { loadScene, SceneError } from '../../store/dispatch.ts';
import { noteError } from '../../perf.ts';
import { saveRoot, targetOf } from '../../open-project.ts';
import { sceneStore } from '../../scene-store.ts';
import { clearHistory } from '../history.ts';

export function useSceneLoad(root: string | null): void {
  useEffect(() => {
    if (root === null) {
      sceneStore.set((prev) => ({ ...prev, scene: null, loading: false, error: null, hashes: {} }));
      return;
    }
    const target = targetOf(root);
    if (target === null) return;

    let alive = true;
    saveRoot(root);
    // 换工程就清撤销栈：快照里的路径只对上一个 root 有意义（`history.ts` 第 3 条纪律）。
    clearHistory();
    sceneStore.set((prev) => ({ ...prev, root, loading: true, error: null }));

    void loadScene(target)
      .then(({ scene, ms, hashes }) => {
        if (!alive) return;
        sceneStore.set({ scene, root, loading: false, error: null, hashes });
        // 往返耗时进 `__perf`：假设 2 的数是量出来的，不是估的。
        (globalThis as { __perfSceneMs?: number }).__perfSceneMs = ms;
      })
      .catch((error: unknown) => {
        if (!alive) return;
        noteError(error);
        const detail =
          error instanceof SceneError && error.issues.length > 0
            ? `${error.message}：${error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')}`
            : error instanceof Error
              ? error.message
              : String(error);
        sceneStore.set({ scene: null, root, loading: false, error: detail, hashes: {} });
      });
    return () => {
      alive = false;
    };
  }, [root]);
}
