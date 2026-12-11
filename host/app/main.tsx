// B3a · 编排页入口
//
// 刻意**不用 StrictMode**：它会在开发态把组件渲染两次、effect 跑两次，
// 而 A7 的验收正是"播放 10 秒 `__perf.renders === 0`"——一个为了抓副作用而存在的开关，
// 会让这条验收永远需要一个"减去 StrictMode 那两次"的补丁。副作用纪律靠门禁，
// 不靠渲染两次来暴露（见 arch-6 ⑩）。
import { createRoot } from 'react-dom/client';
import { AppShell } from './AppShell.tsx';
import { installPerf, noteError } from '../perf.ts';
import { readRoot } from './openProject.ts';
import { sceneStore } from './state.ts';

installPerf();
// 会话里的根要在首帧之前进 store：否则壳第一帧是 no-root（会闪一下路径面板），
// 再被 effect 改回 ready——那个闪烁在远处看着像"程序重开了一次"。
sceneStore.set((prev) => ({ ...prev, root: readRoot() }));

const host = document.getElementById('root');
if (host === null) throw new Error('#root 没找到：host/app/index.html 与这份入口脱节了');

createRoot(host).render(<AppShell />);

addEventListener('error', (event) => noteError(event.error ?? event.message));
addEventListener('unhandledrejection', (event) => noteError(event.reason));
