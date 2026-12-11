// B3c · 改一条行为的时间参数（纯函数，落盘之前唯一该改数据的地方）
//
// 三个约束，都在这里断，不留给调用方：
//   1. `bid` 必须存在——静默什么都不改，比报错更难查；
//   2. `at ≥ 0`、`dur > 0`——schema 也是这么要求的，早报比等到 `/op` 返回 400 好；
//   3. 改完仍不能有同刻冲突——B2 的 `assertNoConflicts` 在这里第一次被"编辑动作"用到。
//      `dur` 拉长去覆盖另一条 `move` 是最容易犯的错，报错要指到两条 `bid`。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Behavior } from '../../contract/schema/behavior.ts';
import { assertNoConflicts } from '../../runtime/conflict.ts';
import round4 from '../../runtime/round.ts';

export interface TimePatch {
  readonly at?: number;
  readonly dur?: number;
}

export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

const patched = (behavior: Behavior, patch: TimePatch): Behavior => ({
  ...behavior,
  at: patch.at === undefined ? behavior.at : round4(patch.at),
  dur: patch.dur === undefined ? behavior.dur : round4(patch.dur),
});

/**
 * 返回新的 clip（原对象不动）。**不排序**：行为顺序是文件里的顺序，
 * 账本按 `at` 排序是求值期的事（B2 前置的 `VERB_RANK`），写回去时打乱顺序只会制造 diff。
 */
export function patchBehavior(clip: Clip, bid: string, patch: TimePatch): Clip {
  const index = clip.behaviors.findIndex((behavior) => behavior.bid === bid);
  if (index === -1) throw new EditError(`clip "${clip.id}" 里没有行为 "${bid}"：块被删了还是看错了实例`);

  const next = clip.behaviors.map((behavior, i) => (i === index ? patched(behavior, patch) : behavior));
  const changed = next[index];
  if (changed === undefined) throw new EditError(`改 "${bid}" 时下标越界：这是代码错，不是数据错`);

  if (changed.at < 0) throw new EditError(`"${bid}" 的 at 不能为负（${changed.at}）`);
  if (changed.dur <= 0) throw new EditError(`"${bid}" 的 dur 必须大于 0（${changed.dur}）：schema 也不收 0`);

  const result: Clip = { ...clip, behaviors: next };
  // 冲突检测在这里跑：拖右端把 dur 拉长，最容易撞上后面那条 move。
  assertNoConflicts(result);
  return result;
}
