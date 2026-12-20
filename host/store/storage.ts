// localStorage 读写守卫：隐私模式 / 浏览器禁用存储 / file:// 下访问都可能同步抛错，
// 这里统一兜底成「读不到 = null、写/删不成 = false」，调用方不再逐处 try/catch 或判 typeof localStorage。

/** 读一个键；没有 / 存储不可用都回 null。 */
export function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** 写一个键；返回是否写成（隐私模式 / 配额满时 false，不抛）。 */
export function writeStorage(key: string, value: string): boolean {
  try {
    const storage = globalThis.localStorage;
    if (storage === undefined || storage === null) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** 删一个键；返回是否删成（存储不可用同样 false，不抛）。 */
export function removeStorage(key: string): boolean {
  try {
    const storage = globalThis.localStorage;
    if (storage === undefined || storage === null) return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}