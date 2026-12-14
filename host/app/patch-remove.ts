// 「删掉一条行为块」。
//
// 为什么单独一件：剪辑时最常见的动作不是"改参数"，是"这条不要了"。此前只有整层撤销能去掉
// 误加的块——一旦又改了两笔，撤销栈里就再也回不到那一手了。
//
// 三条口径：
//   1. 只删 `behaviors` 里的块；取景块（`channels[].blocks`）不归这里（它被 schema 要求至少一条 cam）；
//   2. 删完重跑 `assertNoConflicts`：删掉中间一块不该让剩下的两块变成同刻冲突（若变了，说明
//      这份数据本来就有问题，宁可当场报出来）；
//   3. **允许删到实例一条块都不剩**：那是"这一段里它不出现"，是合法表达，不是错误。
import type { Clip } from '../../contract/schema/clip.ts';
import { assertNoConflicts } from '../../runtime/conflict.ts';
import { EditError } from './patch.ts';

export function removeBehavior(clip: Clip, bid: string): Clip {
  const target = clip.behaviors.find((behavior) => behavior.bid === bid);
  if (target === undefined) throw new EditError(`这一段没有 bid = "${bid}" 的行为块（可能已被删掉）`);
  const result: Clip = { ...clip, behaviors: clip.behaviors.filter((behavior) => behavior.bid !== bid) };
  assertNoConflicts(result);
  return result;
}
