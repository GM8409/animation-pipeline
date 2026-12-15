// 同一份文件的写盘串行（`/op` 的 `base` 是乐观锁：hash 不匹配就 409 拒掉）
//
// 为什么需要：界面上"松手就落盘"的动作（拖部件、改滑杆、方向键微移）一快就会叠，
// 第二个请求如果还带着上一次的 base，服务端会当"别人改过"拒掉——回执写"没写进去"，
// 画面上就成了"拉回原位"。这不是并发写坏了文件，是我们自己撞自己的锁。
//
// 串行只管**序**，不管合并：排队期间每次写都重新取当时的内存与 hash（调用方在 task 里取），
// 所以后一次写看到的一定是前一次写完之后的状态。
const tails = new Map<string, Promise<unknown>>();

/**
 * 把 `task` 排在 `file` 这一队的末尾，等前面的写完（成功失败都继续）。
 * `key` 用文件路径：不同文件互不阻塞。
 */
export function serialized<T>(file: string, task: () => Promise<T>): Promise<T> {
  const prev = tails.get(file) ?? Promise.resolve();
  // 前一个失败也要接着跑：一次 409 不该把这队的后续写全卡死。
  const next = prev.then(task, task);
  tails.set(file, next.then(
    () => undefined,
    () => undefined,
  ));
  return next;
}

/** 只给测试：等某一队排空（生产代码不需要知道队尾）。 */
export function drainWrites(file: string): Promise<void> {
  const tail = tails.get(file);
  return tail === undefined ? Promise.resolve() : tail.then(() => undefined);
}