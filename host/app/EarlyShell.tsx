// B8c4 · 壳外的三种状态（没有工程 / 正在读 / 读失败）。
//
// 从 AppShell.tsx 拆出来：`AppShell` 的函数体硬线是 80 行（check-size），四段早退挤在里面时是 106 行。
// 拆完 `AppShell` 只剩"取数 + ready 的那棵树"，状态判断只在这一个文件里。
import { sceneStore } from '../scene-store.ts';
import { ProjectModal } from './ProjectModal.tsx';

export function EarlyShell({ state }: { state: ReturnType<typeof sceneStore.get> }) {
  if (state.root === null) {
    return (
      <main className="shell" data-testid="shell" data-state="no-root">
        <ProjectModal root={null} onOpen={(root) => sceneStore.set((prev) => ({ ...prev, root }))} />
      </main>
    );
  }
  if (state.loading) {
    return (
      <div className="shell" data-testid="shell" data-state="loading">
        <p className="empty">读取 {state.root} …</p>
      </div>
    );
  }
  return (
    <div className="shell" data-testid="shell" data-state="error">
      <p className="empty">读不进来：{state.error}</p>
    </div>
  );
}
