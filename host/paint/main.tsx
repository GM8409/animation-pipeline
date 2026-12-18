// 入口：一个 app 两个区域（绘画台 / 剪辑）。`AppShell` 负责读 `/scene` 与切区域。
//
// 不挂 StrictMode 的理由与 `host/app/main.tsx` 相同（A7 的 renders 账）。
import { createRoot } from 'react-dom/client';
import { AppShell } from '../app/AppShell.tsx';
import { installPerf, noteError } from '../perf.ts';
import { readRoot } from '../open-project.ts';
import { sceneStore } from '../scene-store.ts';

installPerf();
sceneStore.set((prev) => ({ ...prev, root: readRoot() }));

const host = document.getElementById('root');
if (host === null) throw new Error('#root 没找到：host/paint/index.html 与这份入口脱节了');

createRoot(host).render(<AppShell />);

addEventListener('error', (event) => noteError(event.error ?? event.message));
addEventListener('unhandledrejection', (event) => noteError(event.reason));
