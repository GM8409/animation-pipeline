// B8d2 · 撤销的落点：后端不记"上一次写的是哪份"（A8 无状态），所以 host 记。
//
// 只记**文件路径**，不记内容：撤销本身是 writer 的 `.bak` 在做，host 这边多存一份
// 就是第二份真值——失败时两边会各说各的。
//
// 为什么写进 `localStorage`（B8d2 手测撞出来的）：只放内存里的话，Vite 一热更 / 人一刷新，
// "上次写的是哪份"就没了，撤销按钮变成"这个会话还没写盘"——但磁盘上的 `.bak` 明明还在。
// 存的是路径而不是内容，跨刷新不产生第二份真值。

const KEY = 'anim.lastWritten';

const read = (): string | null => {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
};

let last: string | null = read();

/** 每写一份文档就调一次（`commitClip` / `commitProto` 的出口）。 */
export function markWritten(file: string): void {
  last = file;
  try {
    globalThis.localStorage?.setItem(KEY, file);
  } catch {
    /* 存储不可用（无痕 / 测试环境）：退化成"只活这一次会话" */
  }
}

/** 最近写过的那份；`null` = 这个浏览器还没写过东西（此时撤销该明确说"没得撤"）。 */
export function lastWritten(): string | null {
  return last;
}

/** 清掉（测试之间、或换工程时）。 */
export function forgetWritten(): void {
  last = null;
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* 同上 */
  }
}
