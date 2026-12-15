// 全局错误横幅的消息总线（UI v2 ⑤）：
//
// 写盘 409 / 撤销失败 / 工程载入失败都往这儿说，`BannerHost` 挂两页顶部接它。
// 不进 sceneStore：错误是"这一次操作的回执"，不是工程快照；换工程不该带着上一条错。
import { useSyncExternalStore } from 'react';

export interface ErrorNote {
  readonly message: string;
  /** 可重试（409 重读再写 / 撤销重来）：给了横幅才出「重试」。 */
  readonly retry?: () => void;
}

let current: ErrorNote | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = (): ErrorNote | null => current;

/** 说一条错误；`retry` 给了横幅右侧才出「重试」。 */
export function publishError(message: string, retry?: () => void): void {
  current = { message, retry };
  for (const listener of listeners) listener();
}

/** 清掉当前错误（成功回执到来时由宿主调）。 */
export function dismissError(): void {
  current = null;
  for (const listener of listeners) listener();
}

/** 只读当前这条错误。 */
export function useErrorNote(): ErrorNote | null {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
