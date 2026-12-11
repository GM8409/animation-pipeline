// B8d2 · 撤销一次（draw 的 `#undoBtn`）· 纯逻辑：找"上次写的那份"→ `/undo` → 整份重读
//
// 与 `useUndo` 分开的原因和 `patch-*` 一样：把"会不会撤"和"按了按钮显示什么"拆开，
// 前者可以不进 React 直接测（真 writer）。这里不碰 store，返回新 scene 让调用方去 set。
import { loadScene } from '../store/dispatch.ts';
import type { Loaded, WriterTarget } from '../store/dispatch.ts';
import { lastWritten } from './last-write.ts';

export class UndoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UndoError';
  }
}

export interface Undone extends Loaded {
  /** 被撤销的那份文件（项目根相对路径）。 */
  readonly file: string;
}

/**
 * 撤一次：没有可撤的（这个会话还没写过）与后端 400（没 .bak）都抛 `UndoError`。
 *
 * 后端不记"上次写的是哪份"（A8），所以文件由 host 的 `lastWritten()` 给；
 * 撤销本身是 writer 的 `.bak` 在磁盘上换回去，这里只负责把那之后的事实读回来。
 */
export async function undoLast(target: WriterTarget): Promise<Undone> {
  const file = lastWritten();
  if (file === null) throw new UndoError('还没有可撤销的写盘（工程层不进撤销，只有文档层有 .bak）');

  const response = await fetch(`${target.base}/undo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-project-root': target.root },
    body: JSON.stringify({ file }),
  });
  if (!response.ok) {
    const text = await response.text();
    let message = `${response.status}`;
    try {
      const body = JSON.parse(text) as { error?: { message?: string } };
      message = body.error?.message ?? message;
    } catch {
      message = text.slice(0, 200);
    }
    throw new UndoError(message.includes('没写过') || message.includes('.bak') ? `没撤成：${file} 没有上一版` : `没撤成：${message}`);
  }
  const loaded = await loadScene(target);
  return { ...loaded, file };
}
