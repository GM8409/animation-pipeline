// 坞区那一行回执（"已加一块 move · 1.2s 起（40 ms）"）的唯一出处。
//
// 为什么要共用一份：原先每个 hook 各存一个 status，`Editor` 用 `undo.status ?? edits.status` 拼。
// 撤销过一次之后 `undo.status` 一直挂着不清，后面删块、改段长、加字幕的回执全被它盖住——
// 手测里的表现是"我删了块，右栏还在说已撤销"，看着像没删掉。
//
// 现在谁最后说话就显示谁：每个会改盘的动作在给自己那份 status 赋值的同时 `publishStatus` 一次，
// 显示端只订阅这一份。旧 hook 的 `status` 字段留着（有单测直接断言它），但界面不再拼它们。
import { useCallback, useState, useSyncExternalStore } from 'react';

let current: string | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = (): string | undefined => current;

/** 说一句话（`undefined` = 清空）。后来者覆盖先来者，没有队列、没有超时。 */
export function publishStatus(text: string | undefined): void {
  current = text;
  for (const listener of listeners) listener();
}

/** 只读当前这句话。没说过就是 `undefined`（坞里什么都不显示）。 */
export function useStatus(): string | undefined {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** 右下角 toast 总开关：剪辑区把回执收进日志坞，不弹 toast（失败横幅不受影响）。 */
let toastOn = true;

export function setStatusToast(on: boolean): void {
  toastOn = on;
}

export function statusToastOn(): boolean {
  return toastOn;
}

/**
 * 各个编辑 hook 的口子：`[say, status]`。
 * `status` 仍留在 hook 里（有单测直接断言它），`say` 同时发给界面那一份。
 */
export function useSay(): readonly [(text: string | undefined) => void, string | undefined] {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const say = useCallback((text: string | undefined): void => {
    setStatus(text);
    publishStatus(text);
  }, []);
  return [say, status];
}