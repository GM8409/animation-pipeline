// B3a · "现在编辑哪个工程"是会话态（arch-4 G11 会话档）
//
// 存在 `sessionStorage` 而不是 localStorage：换标签页不算同一个工作现场，
// 但刷新不能丢（验收 5 的最后一条）。工程路径本身不进工程文件，也不进 git。
//
// 只走 URL / writer 的 `/fs`，**绝不碰浏览器的目录选择框**：远程 Linux 上
// `showDirectoryPicker` 选的是客户端磁盘，路径在服务器上不存在（已知坑 5）。
import type { WriterTarget } from './store/dispatch.ts';
import { rememberRecentProject } from './recent-projects.ts';

const ROOT_KEY = 'anim:project-root';
const WRITER_KEY = 'anim:writer';
const DEFAULT_WRITER = 'http://127.0.0.1:5174';

const trimSlash = (value: string): string => value.replace(/\/+$/, '');

/** 读会话里的根；`?root=` 优先（方便探针与粘贴链接），其次 sessionStorage。 */
export function readRoot(): string | null {
  const fromQuery = new URLSearchParams(location.search).get('root');
  if (fromQuery !== null && fromQuery !== '') return fromQuery;
  try {
    return sessionStorage.getItem(ROOT_KEY);
  } catch {
    // 隐私模式会抛：没有会话记忆就当没打开过，走 modal，不崩。
    return null;
  }
}

export function saveRoot(root: string): void {
  try {
    sessionStorage.setItem(ROOT_KEY, root);
  } catch {
    // 同上：记不住就算了，本次会话里 store 里那份仍然有效。
  }
  rememberRecentProject(root);
}

export function clearRoot(): void {
  try {
    sessionStorage.removeItem(ROOT_KEY);
  } catch {
    // 忽略
  }
}

/** writer 地址：`?writer=` 优先，其次会话，最后 5174。 */
export function readWriter(): string {
  const fromQuery = new URLSearchParams(location.search).get('writer');
  if (fromQuery !== null && fromQuery !== '') return trimSlash(fromQuery);
  try {
    const saved = sessionStorage.getItem(WRITER_KEY);
    if (saved !== null && saved !== '') return saved;
  } catch {
    // 忽略
  }
  return DEFAULT_WRITER;
}

export function saveWriter(base: string): void {
  try {
    sessionStorage.setItem(WRITER_KEY, trimSlash(base));
  } catch {
    // 忽略
  }
}

/** 组出 writer 请求目标；没有根时返回 null（页面该弹打开面板）。 */
export function targetOf(root: string | null): WriterTarget | null {
  if (root === null || root === '') return null;
  return { base: readWriter(), root };
}
