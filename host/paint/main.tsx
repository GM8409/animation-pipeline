// B8e · 绘画台入口：这一页只装 `sceneStore.root`，不装时间轴（没有 `?t=` 这种东西）
//
// 不挂 StrictMode 的理由与 `host/app/main.tsx` 相同（A7 的 renders 账）。
import { createRoot } from 'react-dom/client';
import { PaintShell } from './PaintShell.tsx';
import { installPerf, noteError } from '../perf.ts';
import { readRoot } from '../app/openProject.ts';
import { sceneStore } from '../scene-store.ts';

installPerf();
sceneStore.set((prev) => ({ ...prev, root: readRoot() }));

const host = document.getElementById('root');
if (host === null) throw new Error('#root 没找到：host/paint/index.html 与这份入口脱节了');

createRoot(host).render(<PaintShell />);

addEventListener('error', (event) => noteError(event.error ?? event.message));
addEventListener('unhandledrejection', (event) => noteError(event.reason));
