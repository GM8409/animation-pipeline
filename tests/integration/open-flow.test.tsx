// @vitest-environment happy-dom
// B3d · 从"没有工程"到"画面有段"：面板 → /fs → /init? 不，是 /scene → store
//
// 前面那份 `project-modal.test.tsx` 用假 fetch 验分支；这一份**真起 writer**，
// 只为了验那唯一一处容易漏的接线：面板点"打开"之后，`sceneStore.root` 变 →
// `useSceneLoad` 去拉 `/scene` → store 里真的有几段。
//
// 不渲染 `AppShell`：它要 2D context，happy-dom 没有。壳里除了这条接线，其余都被
// 探针（真浏览器）覆盖，所以这里用最小 Harness 只拼这一段。
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { ProjectModal } from '../../host/app/ProjectModal';
import { useSceneLoad } from '../../host/app/hooks/useSceneLoad';
import { useSnap } from '../../host/store/useSnap';
import { sceneStore } from '../../host/scene-store';
import { pinWriter } from '../support/writer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let work: string;
let close: () => Promise<void>;
let host: HTMLDivElement;
let root: Root;

/** 壳里那两句的等价物：root 变了就去拉 /scene。 */
function Harness() {
  const projectRoot = useSnap(sceneStore, (state) => state.root);
  useSceneLoad(projectRoot);
  return (
    <ProjectModal
      root={projectRoot}
      onOpen={(next) => sceneStore.set((prev) => ({ ...prev, root: next }))}
    />
  );
}

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
};

/**
 * 等条件成立（最多 `ms`）：这里真起 writer 读盘，等"两个 60ms"是赌机器不忙——
 * 并行跑门禁时被打断过两次。轮询到条件成立就往下走，才是这条测试要的语义。
 * 超时直接抛：别让"没拉到"滑到断言里炸成一句看不懂的 TypeError。
 */
const until = async (ok: () => boolean, ms = 3000): Promise<void> => {
  const end = Date.now() + ms;
  while (Date.now() < end && !ok()) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  }
  if (!ok()) throw new Error(`until 超时：条件 ${ms}ms 内未成立`);
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-open-'));
  // happy-dom 里 `import.meta.url` 不是 file://（是 http://localhost/…），只能拼 cwd
  cpSync(path.join(process.cwd(), 'projects', 'demo'), path.join(work, 'demo'), { recursive: true });
  const started = await startWriterServer({ root: path.join(work, 'demo'), fsRoot: work });
  // 只认自己起的这台：`readWriter()` 先看 `?writer=` 查询、再看会话，
  // `isolate:false` 下同 worker 里别的文件可能残留查询/旧地址，不清掉 `/fs` 就列到别人的根。
  pinWriter(started.url);
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

beforeEach(() => {
  sceneStore.set({ scene: null, root: null, loading: false, error: null, hashes: {} });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
});

describe('没有工程 → 面板 → 打开 → store 有段', () => {
  it('首屏就是面板，且列出 fsRoot 下的 demo（带 ▣）', async () => {
    await act(async () => {
      root.render(<Harness />);
    });
    await flush();
    await until(() => document.querySelector('[data-testid="dir-demo"]') !== null);
    expect(document.querySelector('[data-testid="project-modal"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="dir-demo"]')?.getAttribute('data-project')).toBe('1');
  });

  it('点 demo：/scene 真拉回来，store 里 1 段、无错误', async () => {
    await act(async () => {
      root.render(<Harness />);
    });
    await flush();
    await until(() => document.querySelector('[data-testid="dir-demo"]') !== null);
    await act(async () => {
      document.querySelector<HTMLElement>('[data-testid="dir-demo"]')?.click();
    });
    await until(() => sceneStore.get().scene !== null);
    const state = sceneStore.get();
    expect(state.error).toBeNull();
    expect(state.root).toBe(path.join(work, 'demo'));
    expect(state.scene?.clips.map((clip) => clip.id)).toEqual(['intro', 'body', 'outro']);
    // 面板消失的前提是 root 已就位（壳据此切 ready）
    expect(state.loading).toBe(false);
  });
});
