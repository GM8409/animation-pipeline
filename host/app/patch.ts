// B3c · 改一条行为的时间参数（纯函数，落盘之前唯一该改数据的地方）
//
// 三个约束，都在这里断，不留给调用方：
//   1. `bid` 必须存在——静默什么都不改，比报错更难查；
//   2. `at ≥ 0`、`dur > 0`——schema 也是这么要求的，早报比等到 `/op` 返回 400 好；
//   3. 改完仍不能有同刻冲突——B2 的 `assertNoConflicts` 在这里第一次被"编辑动作"用到。
//      `dur` 拉长去覆盖另一条 `move` 是最容易犯的错，报错要指到两条 `bid`。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Behavior } from '../../contract/schema/behavior.ts';
import { IMPLEMENTED_VERBS } from '../../contract/schema/verbs.ts';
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

export interface MoveDelta {
  /** 世界单位，正方向 = 右 / 下。 */
  readonly dx: number;
  readonly dy: number;
}

/**
 * 平移一个实例：`appear` 的出生位置 + 它所有 `move` 的落脚点一起挪。
 *
 * 为什么不是"新增一条 `move` 行为"（todo-7 风险 1）：那会在时间轴上凭空多一个块，
 * 撤销一次只退掉那一条，用户看到的是"位置回了一半"。整份轨迹一起平移才是"拖这个实例"。
 *
 * 落点是常量表（`{mark:'C4'}`），不能平移它本身，就叠在它的 `dx/dy` 上——
 * 这样"按 C4 排的构图"在工程改落点后仍然跟着走，没有被拖动作废。
 */
export function shiftInstances(clip: Clip, ids: readonly string[], delta: MoveDelta): Clip {
  if (delta.dx === 0 && delta.dy === 0) throw new EditError('位移是 0：不该产生一条命令');
  const wanted = new Set(ids);
  if (wanted.size === 0) throw new EditError('没有选中的实例：拖动前必须先选中');

  let touched = 0;
  const next = clip.behaviors.map((behavior) => {
    if (!wanted.has(behavior.id)) return behavior;
    // 展开**原始** params 而不是 parse 出来的那份：schema 一旦是 strip，parse 会悄悄吃掉
    // 我们还看不懂的键，写回去就等于删了作者的字段。
    const raw = behavior.params as Record<string, unknown>;
    if (behavior.action === 'appear') {
      const params = IMPLEMENTED_VERBS.appear.parse(behavior.params);
      touched += 1;
      // x / y 在 schema 里是可选的（`appear` 只给 proto 也是合法的，默认落在原点）：
      // `undefined + 10` 是 NaN，写出去就是 `"x": null`。缺省按 0 处理，再把新坐标写成显式值。
      return {
        ...behavior,
        params: {
          ...raw,
          x: round4((params.x ?? 0) + delta.dx),
          y: round4((params.y ?? 0) + delta.dy),
        },
      };
    }
    if (behavior.action === 'move') {
      const params = IMPLEMENTED_VERBS.move.parse(behavior.params);
      const to = params.to;
      touched += 1;
      const rawTo = raw.to as Record<string, unknown>;
      if (to.mark !== undefined) {
        return {
          ...behavior,
          params: {
            ...raw,
            to: { ...rawTo, dx: round4((to.dx ?? 0) + delta.dx), dy: round4((to.dy ?? 0) + delta.dy) },
          },
        };
      }
      return {
        ...behavior,
        params: {
          ...raw,
          to: { x: round4((to.x ?? 0) + delta.dx), y: round4((to.y ?? 0) + delta.dy) },
        },
      };
    }
    return behavior;
  });

  if (touched === 0) {
    throw new EditError(`clip "${clip.id}" 里找不到可平移的实例：没有 appear 就没有出生位置`);
  }
  return { ...clip, behaviors: next };
}
