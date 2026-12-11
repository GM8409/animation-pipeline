// B3a · `window.__perf`：给探针与验收读的那几个数（A7 打点）
//
// 只有五个字段 + 错误表，故意的：字段一多，就会有人往这里塞"方便调试"的缓存，
// 然后 A7 的 `renders === 0` 变成"看起来是 0"。
//
// 口径：
//   · `frames` 画布真画了几帧（孤岛里自增，React 一份不加）；
//   · `renders` 壳/坞渲染了几次（组件顶部自增，用来验"播放时坞不动"）；
//   · `mounts` 画布挂载次数（HMR 或重挂会 > 1，探针据此判断"是不是同一块画布"）。
export interface Perf {
  frames: number;
  renders: number;
  mounts: number;
  lastT: number;
  lastHash: string;
  errors: string[];
}

const state: Perf = { frames: 0, renders: 0, mounts: 0, lastT: 0, lastHash: '', errors: [] };

/** 挂到 `window.__perf`，返回同一个对象（测试里不必读 window）。 */
export function installPerf(): Perf {
  (globalThis as { __perf?: Perf }).__perf = state;
  return state;
}

export function perf(): Perf {
  return state;
}

export function noteError(error: unknown): void {
  state.errors.push(error instanceof Error ? error.message : String(error));
}
