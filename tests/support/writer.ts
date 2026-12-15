// B3d-防复发 · writer 地址的环境钉法
//
// vitest `isolate:false`：同一个 worker 跑完所有文件，`location.search` 与 `sessionStorage`
// 在文件间共享。`readWriter()` 的优先级是 `?writer=` 查询 → sessionStorage `anim:writer`
// → 默认 5174，于是"谁最后写谁算数"。自己起 writer 的测试如果只 `saveWriter(ours)`，
// 赢不过上一个文件留下的查询串；查询/会话为空又会退回 dev writer 5174，`/fs` 就列到
// 仓库的 projects/demo。这里把三层钉法抽成一把钥匙，起 writer 的测试统一调它。
import { saveWriter } from '../../host/open-project.ts';

export const WRITER_KEY = 'anim:writer';
export const ROOT_KEY = 'anim:project-root';

/** 清掉环境里的 writer/root 残留：查询串整体丢掉（`?writer=` / `?root=`），会话两把钥匙移除。 */
export function clearWriterAmbient(): void {
  history.replaceState(null, '', location.pathname);
  try {
    sessionStorage.removeItem(WRITER_KEY);
    sessionStorage.removeItem(ROOT_KEY);
  } catch {
    // 隐私模式没有会话记忆：记不住就算了，查询串已清，readWriter 退回默认值。
  }
}

/** 钉死自己起的 writer：清环境 → saveWriter(ours)，`readWriter()` 只认这台。 */
export function pinWriter(url: string): void {
  clearWriterAmbient();
  saveWriter(url);
}
