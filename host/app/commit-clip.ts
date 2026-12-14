// 写盘出口（唯一一条）：patch 出来的 clip → `/op` → 校验写回的那份 → 交出 hash。
//
// 为什么单独一个文件（2026-12-15 拆的）：`commit.ts` 的导出撞了 8 个的硬线，而
// "patch 之后怎么落盘"是**所有** commit 入口共用的同一段逻辑，不是某一族操作的私事。
// 拆出去以后，"加一块"那族（`commit-add.ts`）也能走同一条出口，而不是自己再写一份 `postDoc`
// ——两个入口各自漂是这段代码最初要解决的问题。
import type { Clip } from '../../contract/schema/clip.ts';
import { ClipSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten } from './last-write.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';

export interface CommitResult {
  readonly clip: Clip;
  /** 两次 HTTP 之间最关键的那段（patch + 校验 + 写盘）花的时间。 */
  readonly ms: number;
  /** 写完之后这份文件的 hash：下一次编辑的 `base`，别处改过就会 409（B7h）。 */
  readonly hash: string;
}

/**
 * `base` 是这份文件的"我读到的是哪一版"。给了就开乐观锁：writer 发现磁盘变了会 409，
 * 而不是把别人的改动悄悄盖掉；不给 = 无条件覆盖（老调用点与"我知道我在干什么"的场景）。
 */
export async function commitClip(
  target: WriterTarget,
  file: string,
  next: Clip,
  base?: string,
): Promise<CommitResult> {
  const posted = await postDoc(target, file, next, base);
  markWritten(file);
  // 写回的是后端校验过的那份；不用本地 `next`——两者一旦不同（比如后端按 schema 做了归一），
  // 内存里就会留一份"看起来刚写过"的假文档。
  const checked = validate<Clip>(ClipSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { clip: checked.data, ms: posted.ms, hash: posted.hash };
}
