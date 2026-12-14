// B8d4 · 原型的写盘出口（从 `commit.ts` 拆出来）
//
// 拆的理由只有一条：`commit.ts` 同时在管"改 clip"与"改原型"两件事，而 `check-size`
// 的"值导出 ≤8"已经顶满——再加一个"删骨"就得挤掉一个真在用的。按职责切，两边各留一份出口。
//
// 与 `commitClip` 同一条纪律：**写回的是后端校验过的那份**，不用本地，否则内存里会留
// 一份"看起来刚写过"的假文档。
import type { Prototype } from '../../contract/schema/prototype.ts';
import { PrototypeSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { markWritten } from './last-write.ts';
import { recordStep } from './history.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';

export interface ProtoResult {
  readonly proto: Prototype;
  readonly ms: number;
  readonly hash: string;
}

/**
 * 改原型（B7j 骨长/加子骨、B8d4 删骨）：写回的那份照样过 schema 再进内存。
 * `before` 是写之前那份原型：写成功后记进撤销栈（`history.ts`），撤销才能一次退一层。
 */
export async function commitProto(
  target: WriterTarget,
  file: string,
  proto: Prototype,
  base?: string,
  before?: Prototype,
): Promise<ProtoResult> {
  const posted = await postDoc(target, file, proto, base);
  markWritten(file);
  if (before !== undefined) recordStep(target.root, [{ file, doc: before }]);
  const checked = validate<Prototype>(PrototypeSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { proto: checked.data, ms: posted.ms, hash: posted.hash };
}
