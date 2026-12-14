// 改 `entry`（这一段接着上一段的谁演）的写盘出口。
//
// 为什么单开一个而不是塞进 `commit.ts`：那条是**行为块**的入口（按 bid 找块再改），
// 而这里改的是 clip 自己的一个字段——`entry` 不在任何一条行为里，是段与段之间的接线。
import type { Clip } from '../../contract/schema/clip.ts';
import { ClipSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten } from './last-write.ts';
import { recordStep } from './history.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';

export interface CarryCommit {
  readonly clip: Clip;
  readonly hash: string;
  readonly ms: number;
}

/**
 * 把 `entry` 换成 `entry`（排序去重后写）。**撤销记的是整份 clip 的上一版**：
 * entry 是 clip 级字段，没有"单独回滚一个数组"的粒度，硬编一个反而和撤销栈对不上。
 */
export async function commitCarry(
  target: WriterTarget,
  file: string,
  clip: Clip,
  entry: readonly string[],
  base?: string,
): Promise<CarryCommit> {
  const uniq = [...new Set(entry)].sort();
  if (uniq.length === clip.entry.length && uniq.every((id, i) => id === clip.entry[i])) {
    // 名单没变就不写盘：白写一次会多一层撤销，Ctrl+Z 却看不出任何变化。
    return { clip, hash: base ?? '', ms: 0 };
  }
  const posted = await postDoc(target, file, { ...clip, entry: uniq }, base);
  markWritten(file);
  recordStep(target.root, [{ file, doc: clip }]);
  const checked = validate<Clip>(ClipSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { clip: checked.data, hash: posted.hash, ms: posted.ms };
}