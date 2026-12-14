// 「加一条行为块」的落盘规则（2026-12-15 从 `patch.ts` 拆出来的第二件）。
//
// 拆的理由不是行数，是**口径**：`patch.ts` 管的是"改已有的块 / 删 / 摆姿态"，
// 这一件管的是"凭空造一条块"，它多一道 `IMPLEMENTED_VERBS` 的关（表外动作求值器不认，
// 落了盘只会变成"能点、画面不动"）。放在一起时，`patch.ts` 的导出也撞了 8 个的硬线。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Behavior } from '../../contract/schema/behavior.ts';
import { isImplementedVerb } from '../../contract/schema/verbs.ts';
import { assertNoConflicts } from '../../runtime/conflict.ts';
import round4 from '../../runtime/round.ts';
import { EditError } from './patch.ts';
import { nextBid } from './bid.ts';
import { checkedParams } from './params-check.ts';

/** 要新建的一条行为块：动作 + 起点 + 长度 + 参数（`bid` 由这里按现有最大号顺延）。 */
export interface NewBehavior {
  readonly id: string;
  readonly action: string;
  readonly at: number;
  readonly dur: number;
  readonly params: Readonly<Record<string, unknown>>;
}

/**
 * 新建一条行为块（剪辑页在此之前**没有任何入口**能加块，示例里的 8 条全是手写 JSON）。
 *
 * 三条边界都在这里断，不留给调用方：
 *   1. 不收第二条 `appear`——实例的出生点只有一个，想改就改那一条的 `params`；
 *   2. 不收 `IMPLEMENTED_VERBS` 之外的动作——表外动作求值器不认，落盘只会变成"能点、画面不动"；
 *   3. `at/dur` 与 params 一起过校验，最后跑 `assertNoConflicts`：新块最常见的撞法就是
 *      "落在前一块的时间范围里"，同刻两条同类行为谁算数没人知道。
 */
export function addBehavior(clip: Clip, block: NewBehavior): Clip {
  if (block.action === 'appear') throw new EditError('第二条 appear 会让实例有两个出生点：改第一条的 params，别加新的');
  if (!(block.at >= 0)) throw new EditError(`新块的 at 不能为负（${block.at}）`);
  if (!(block.dur > 0)) throw new EditError(`新块的 dur 必须大于 0（${block.dur}）`);
  if (!isImplementedVerb(block.action)) throw new EditError(`动作 "${block.action}" 不在参数表里（IMPLEMENTED_VERBS）：先把它加进表，再谈落块`);
  const behavior: Behavior = {
    bid: nextBid(clip),
    id: block.id,
    action: block.action,
    at: round4(block.at),
    dur: round4(block.dur),
    params: checkedParams(block.action, block.params),
  } as Behavior;
  const result: Clip = { ...clip, behaviors: [...clip.behaviors, behavior] };
  assertNoConflicts(result);
  return result;
}
