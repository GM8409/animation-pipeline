// B8d2 · 撤销一次（draw 的 `#undoBtn`）· 纯逻辑：先走客户端的撤销栈，栈空才回退到 writer 的 `.bak`
//
// 与 `useUndo` 分开的原因和 `patch-*` 一样：把"会不会撤"和"按了按钮显示什么"拆开，
// 前者可以不进 React 直接测（真 writer）。这里不碰 store，返回新 scene 让调用方去 set。
//
// 两条路，顺序不能反：
//   1. **撤销栈**（`history.ts`）：每写一次盘就记一份"写之前那份文档"，撤销 = 把快照当普通 `/op`
//      写回去。这条能一层层退，是人在剪辑页按 Ctrl+Z 期望的行为。
//   2. **writer 的 `/undo`**：`.bak` 只有一级（`write.mjs` 里写明的），刷新页面后栈空了才用它。
//      它只保证"退到上一次写之前"，连按两次拿到的是同一状态。
import { loadScene } from '../store/dispatch.ts';
import type { Loaded, WriterTarget } from '../store/dispatch.ts';
import { postDoc } from '../store/dispatch.ts';
import { lastWrittenFiles } from './last-write.ts';
import { takeStep } from './history.ts';

export class UndoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UndoError';
  }
}

export interface Undone extends Loaded {
  /** 被撤销的那些文件（项目根相对路径，按写盘顺序）；单文件编辑就是一条。 */
  readonly files: readonly string[];
}

/**
 * 撤一次：栈里有就从栈里退，栈空才问 writer 的 `.bak`。
 *
 * 一次编辑可能写了几份（删骨 = 若干 clip + proto）：**按反序写回**，让"后写先回"对上
 * 一次编辑内部的顺序；中途失败时把"已经回过的 / 还没回的"都写进错误里，不假装成功。
 */
export async function undoLast(target: WriterTarget): Promise<Undone> {
  const step = takeStep(target.root);
  if (step !== null) {
    const done: string[] = [];
    for (const item of [...step].reverse()) {
      try {
        await postDoc(target, item.file, item.doc);
      } catch (error) {
        throw new UndoError(
          `没撤成：${item.file} 写不回去（${error instanceof Error ? error.message : String(error)}）` +
            (done.length === 0 ? '' : `；已经回过：${done.join('、')}`),
        );
      }
      done.push(item.file);
    }
    const loaded = await loadScene(target);
    return { ...loaded, files: [...done].reverse() };
  }

  const files = [...lastWrittenFiles()].reverse();
  if (files.length === 0) throw new UndoError('还没有可撤销的写盘（工程层不进撤销，只有文档层有 .bak）');

  const done: string[] = [];
  for (const file of files) {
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
      const tail = done.length === 0 ? '' : `；已经回过：${done.join('、')}`;
      throw new UndoError(
        message.includes('没写过') || message.includes('.bak') ? `没撤成：${file} 没有上一版${tail}` : `没撤成：${message}${tail}`,
      );
    }
    done.push(file);
  }
  const loaded = await loadScene(target);
  return { ...loaded, files: [...files].reverse() };
}
