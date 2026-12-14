// 播放时的"活的 t"：时钟与播放头要跟着走，但**不许写 store**（A7 第 1 条：
// 播放中每帧写 store 会让整棵树每帧重渲染，坞和竖条跟着抖）。
//
// 所以这里是一条极窄的旁路：画布时钟每帧 `publishLiveT`，时钟文字和时间轴播放头
// 各自**直接改 DOM**（textContent / style.left）。暂停时才由 `useCanvasClock` 把
// 最后一帧回写 store，React 再渲染一次——那一帧的值和这里最后推的完全一致，不会跳。
type Listener = (t: number) => void;

const listeners = new Set<Listener>();

export function publishLiveT(t: number): void {
  for (const listener of listeners) listener(t);
}

/** 订阅"此刻放到第几秒"；返回退订。没有订阅者时 publish 是空转。 */
export function onLiveT(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const liveTListenerCount = (): number => listeners.size;
