// 工程 / 撤销写盘的串行队列原子：上一次失败也要让后面的任务继续排上，避免队列卡死。
export interface SerialQueue {
  current: Promise<unknown>;
}

export function enqueueSerial<T>(queue: SerialQueue, task: () => Promise<T>): Promise<T> {
  const run = queue.current.then(task);
  queue.current = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}