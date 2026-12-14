// B4b · 摄像页入口（host/cam/index.html）
//
// 与编排页的区别只有一处：**首帧前把 `?t=` 读进 camStore**。摄像页的播放头是自己的，
// 探针靠 `?t=` 定格某一刻看画面，不看 sessionStorage。
import { createRoot } from 'react-dom/client';
import { CamShell } from './CamShell.tsx';
import { installPerf, noteError } from '../perf.ts';
import { readRoot } from '../app/openProject.ts';
import { sceneStore } from '../scene-store.ts';
import { camStore } from './state.ts';

installPerf();
sceneStore.set((prev) => ({ ...prev, root: readRoot() }));

const preset = new URLSearchParams(location.search).get('t');
if (preset !== null) {
  const t = Number(preset);
  if (Number.isFinite(t)) camStore.set((prev) => ({ ...prev, t }));
}

const host = document.getElementById('root');
if (host === null) throw new Error('#root 没找到：host/cam/index.html 与这份入口脱节了');

createRoot(host).render(<CamShell />);

addEventListener('error', (event) => noteError(event.error ?? event.message));
addEventListener('unhandledrejection', (event) => noteError(event.reason));
