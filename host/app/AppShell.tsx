// B3a · 壳的最小形态：读 `/scene` 并把"读到了什么"摆出来
//
// a 段只验一件事——页面能开、能拿到工程、失败能说清原因。画布与坞是 b/c 段的事，
// 这里连 `<canvas>` 都不出现：先让"数据从文件到界面"这条路短得能一眼看完。
import { useEffect } from 'react';
import { loadScene, SceneError } from '../store/dispatch.ts';
import { noteError, perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { readRoot, saveRoot, targetOf } from './openProject.ts';
import { sceneStore } from './state.ts';

export function AppShell() {
  perf().renders += 1;
  const state = useSnap(sceneStore, (snapshot) => snapshot);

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
        // 往返耗时进 `__perf`，假设 2 要的就是这个数（见 todo-4 阶段一）。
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

  if (state.root === null) {
    return (
      <main data-testid="shell" data-state="no-root">
        <p>还没有打开工程。</p>
        <p>
          用 <code>?root=&lt;工程目录&gt;</code> 打开一个已有工程；B3d 会在这里放打开面板。
        </p>
      </main>
    );
  }

  if (state.loading) {
    return (
      <main data-testid="shell" data-state="loading">
        <p>读取 {state.root} …</p>
      </main>
    );
  }

  if (state.error !== null) {
    return (
      <main data-testid="shell" data-state="error">
        <p>读不进来：{state.error}</p>
      </main>
    );
  }

  const scene = state.scene;
  return (
    <main
      data-testid="shell"
      data-state="ready"
      data-clips={scene?.clips.length ?? 0}
      data-prototypes={scene?.prototypes.length ?? 0}
    >
      <p>{scene?.project.title ?? '（无标题工程）'}</p>
      <p>
        {scene?.clips.length ?? 0} 段 · {scene?.prototypes.length ?? 0} 个原型 · 输出{' '}
        {scene?.project.output.w}×{scene?.project.output.h}
      </p>
    </main>
  );
}
