// B3b · 打开工程：读 `/scene` 并写 `sceneStore`（a 段那段逻辑原样搬出来，换一处）
//
// 搬出来的原因：壳开始有布局了，一个 40 行的 effect 混在 JSX 上面会让"这里在做什么"
// 读不出来。逻辑没改——四态（no-root / loading / error / ready）仍然由壳按 store 渲染。
import { useEffect } from 'react';
import { loadScene, SceneError } from '../../store/dispatch.ts';
import { noteError } from '../../perf.ts';
import { readRoot, saveRoot, targetOf } from '../openProject.ts';
import { sceneStore } from '../state.ts';

export function useSceneLoad(): void {
  useEffect(() => {
    const root = readRoot();
    if (root === null) {
      sceneStore.set((prev) => ({ ...prev, root: null, loading: false, error: null }));
      return;
    }
    const target = targetOf(root);
    if (target === null) return;

    saveRoot(root);
    sceneStore.set((prev) => ({ ...prev, root, loading: true, error: null }));

    void loadScene(target)
      .then(({ scene, ms }) => {
        sceneStore.set({ scene, root, loading: false, error: null });
        // 往返耗时进 `__perf`：假设 2 的数是量出来的，不是估的。
        (globalThis as { __perfSceneMs?: number }).__perfSceneMs = ms;
      })
      .catch((error: unknown) => {
        noteError(error);
        const detail =
          error instanceof SceneError && error.issues.length > 0
            ? `${error.message}：${error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')}`
            : error instanceof Error
              ? error.message
              : String(error);
        sceneStore.set({ scene: null, root, loading: false, error: detail });
      });
  }, []);
}
