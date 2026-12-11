// B8d2 · 撤销的落点：后端不记"上一次写的是哪份"（A8 无状态），所以 host 记。
//
// 只记**文件路径**，不记内容：撤销本身是 writer 的 `.bak` 在做，host 这边多存一份
// 就是第二份真值——失败时两边会各说各的。
//
// 为什么写进 `localStorage`（B8d2 手测撞出来的）：只放内存里的话，Vite 一热更 / 人一刷新，
// "上次写的是哪份"就没了，撤销按钮变成"这个会话还没写盘"——但磁盘上的 `.bak` 明明还在。
// 存的是路径而不是内容，跨刷新不产生第二份真值。
//
// B8e（2026-12-12）：一次编辑可能写**几份**文件（删骨 = 若干段里的 `pose:<骨>` 轨道 +
// proto.json，见 `commitDropBone`），撤销必须把它们当一次编辑一起回。所以这里存的是"上次编辑
// 写过的文件表（按写盘顺序）"，`lastWritten()` 仍给最后一份（老调用点与提示文案用）。
// 旧版存的是单个路径字符串：读的时候兼容，见 `parse`。

const KEY = 'anim.lastWritten';

/** 兼容两种落盘形态：旧的单个路径字符串，新的 JSON 数组。 */
function parse(raw: string | null): string[] {
  if (raw === null || raw === '') return [];
  if (raw.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
    } catch {
      return [];
    }
  }
  return [raw];
}

const read = (): string[] => {
  try {
    return parse(globalThis.localStorage?.getItem(KEY) ?? null);
  } catch {
    return [];
  }
};

let group: string[] = read();

function store(files: readonly string[]): void {
  group = [...files];
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(group));
  } catch {
    /* 存储不可用（无痕 / 测试环境）：退化成"只活这一次会话" */
  }
}

/** 每写一份文档就调一次（`commitClip` / `commitProto` 的出口）：单文件编辑 = 新的一组。 */
export function markWritten(file: string): void {
  store([file]);
}

/**
 * 一次编辑写了几份：整组记下来，撤销按反序回。
 *
 * 用在"删骨"这种跨文件编辑上：前面每份 `commitClip` 都各自 `markWritten` 过一次，
 * 全部写完后再用这里覆盖成一组——中间失败时也要调（把**已经写下去的那几份**记成组）。
 */
export function markWrittenGroup(files: readonly string[]): void {
  if (files.length === 0) return;
  store(files);
}

/** 上次编辑写过的全部文件（按写盘顺序）；空数组 = 这个浏览器还没写过东西。 */
export function lastWrittenFiles(): readonly string[] {
  return group;
}

/** 最近写过的那一份（提示文案 / "有没有得撤"）；`null` = 还没写过。 */
export function lastWritten(): string | null {
  return group.at(-1) ?? null;
}

/** 清掉（测试之间、或换工程时）。 */
export function forgetWritten(): void {
  group = [];
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* 同上 */
  }
}
