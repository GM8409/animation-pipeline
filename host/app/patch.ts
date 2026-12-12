// B3c · 改一条行为的时间参数（纯函数，落盘之前唯一该改数据的地方）
//
// 三个约束，都在这里断，不留给调用方：
//   1. `bid` 必须存在——静默什么都不改，比报错更难查；
//   2. `at ≥ 0`、`dur > 0`——schema 也是这么要求的，早报比等到 `/op` 返回 400 好；
//   3. 改完仍不能有同刻冲突——B2 的 `assertNoConflicts` 在这里第一次被"编辑动作"用到。
//      `dur` 拉长去覆盖另一条 `move` 是最容易犯的错，报错要指到两条 `bid`。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Behavior } from '../../contract/schema/behavior.ts';
import { IMPLEMENTED_VERBS, PoseParamsSchema } from '../../contract/schema/verbs.ts';
import type { ImplementedVerb } from '../../contract/schema/verbs.ts';
import { assertNoConflicts } from '../../runtime/conflict.ts';
import round4 from '../../runtime/round.ts';

/**
 * 改一条行为：时间（`at` / `dur`）或整块参数（`params`）。
 *
 * `params` 是**整块替换**不是深合并：`move.to` 的 `{mark}` 与 `{x,y}` 互斥，
 * 深合并会在"把 mark 换成坐标"时留下 `mark` 键，然后被 schema 的 superRefine 拒掉——
 * 报错位置还指不到人刚才改的那一下。
 */
export interface BehaviorPatch {
  readonly at?: number;
  readonly dur?: number;
  readonly params?: Readonly<Record<string, unknown>>;
}

export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

const patched = (behavior: Behavior, patch: BehaviorPatch): Behavior => ({
  ...behavior,
  at: patch.at === undefined ? behavior.at : round4(patch.at),
  dur: patch.dur === undefined ? behavior.dur : round4(patch.dur),
  ...(patch.params === undefined ? {} : { params: checkedParams(behavior, patch.params) }),
});

/**
 * 参数改完必须还能被自己的 schema 读：坞上的控件是按 schema 生成的，
 * 但"两个都填 / 一个都不填"这类跨字段约束只有 schema 知道。
 * 报错带 `path` 与 `message`——人改的是 `to.mark`，报错就该指到 `to.mark`。
 */
function checkedParams(behavior: Behavior, params: Readonly<Record<string, unknown>>): Behavior['params'] {
  const schema = behavior.action.startsWith('pose:')
    ? PoseParamsSchema
    : IMPLEMENTED_VERBS[behavior.action as ImplementedVerb];
  if (schema === undefined) {
    throw new EditError(
      `"${behavior.bid}" 的动作 ${behavior.action} 不在参数表里（IMPLEMENTED_VERBS）：界面上不给它生控件`,
    );
  }
  const parsed = schema.safeParse(params);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') ?? '?';
    throw new EditError(`"${behavior.bid}" 的参数改不成：${where} ${issue?.message ?? ''}`.trim());
  }
  return parsed.data as Behavior['params'];
}

/**
 * 返回新的 clip（原对象不动）。**不排序**：行为顺序是文件里的顺序，
 * 账本按 `at` 排序是求值期的事（B2 前置的 `VERB_RANK`），写回去时打乱顺序只会制造 diff。
 */
export function patchBehavior(clip: Clip, bid: string, patch: BehaviorPatch): Clip {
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

export interface NewInstance {
  readonly id: string;
  readonly proto: string;
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

/** 下一个 `b<N>`：现有 bid 里数字最大的那个 +1。不按条数，删过块之后也不会撞。 */
const nextBid = (clip: Clip): string => {
  let max = 0;
  for (const behavior of clip.behaviors) {
    const matched = /^b(\d+)$/.exec(behavior.bid);
    if (matched !== null) max = Math.max(max, Number(matched[1]));
  }
  return `b${max + 1}`;
};

/** 实例 id 已被占用就顺延：`A` → `A-2`。生成一个同名实例会让两条行为挤进同一条泳道。 */
export function freshId(clip: Clip, wanted: string): string {
  const used = new Set(clip.behaviors.map((behavior) => behavior.id));
  if (!used.has(wanted)) return wanted;
  let n = 2;
  while (used.has(`${wanted}-${n}`)) n += 1;
  return `${wanted}-${n}`;
}

/**
 * 造一个实例：**一条 `appear` 行为**，不是工程级的实例表（arch-1 B8 推论 1）。
 *
 * 所以"新增实例"与"新增一条行为"是同一件事，删除同理——文件里没有第二处需要同步。
 * 尺寸不写：fig 用它自己的几何量（`measureInstance` 只吃原型），程序化原型用 `spec` 的默认值。
 */
export function addInstance(clip: Clip, instance: NewInstance): Clip {
  const id = freshId(clip, instance.id);
  if (instance.at < 0) throw new EditError(`新实例的 at 不能为负（${instance.at}）`);
  const behavior: Behavior = {
    bid: nextBid(clip),
    id,
    action: 'appear',
    at: round4(instance.at),
    dur: 0.3,
    params: { proto: instance.proto, x: round4(instance.x), y: round4(instance.y) },
  } as Behavior;
  const result: Clip = { ...clip, behaviors: [...clip.behaviors, behavior] };
  assertNoConflicts(result);
  return result;
}

/** 删一个实例：它的**全部**行为一起走。只删一条会留下半个实例（有 move 没 appear）。 */
export function removeInstance(clip: Clip, id: string): Clip {
  const kept = clip.behaviors.filter((behavior) => behavior.id !== id);
  if (kept.length === clip.behaviors.length) {
    throw new EditError(`clip "${clip.id}" 里没有实例 "${id}"：它可能在别的段里`);
  }
  return { ...clip, behaviors: kept };
}

/**
 * 复位姿态（F7，draw 的 `#skPoseReset` / `resetPose`）：把这一段里**全部** `pose:<骨>` 块删掉。
 *
 * draw 的复位清的是运行时的姿态（不落盘）；我们的姿态就是 clip 里的块，所以等价动作是删块。
 * 只删这一段：原型是跨段共享的，但姿态块按段存，别的段的编排是别人写的。
 * 一条都不剩时返回原对象，调用方据此跳过写盘（别刷空 `/op`）。
 */
export function clearPose(clip: Clip): { readonly clip: Clip; readonly removed: number } {
  const kept = clip.behaviors.filter((behavior) => !behavior.action.startsWith('pose:'));
  const removed = clip.behaviors.length - kept.length;
  return removed === 0 ? { clip, removed } : { clip: { ...clip, behaviors: kept }, removed };
}

/** 一次拖骨：`deg` 是相对静息角的增量（度），`at` 是拖动发生的本段时刻。 */export interface PoseSet {
  readonly instance: string;
  readonly bone: string;
  readonly deg: number;
  readonly at: number;
  /** 只在"新建一块"时用；改已有块时长度不动——人拖的是角度，不是时长。 */
  readonly dur?: number;
}

/**
 * 规范化到 (-180, 180] 并只留 0.1°：人拖骨不需要 0.0001 度，
 * 而像素级小数会让"同一个手势两次拖出不同文件"，撤销也失去意义。
 */
const wrapDeg = (deg: number): number => {
  const out = (((deg + 180) % 360) + 360) % 360 - 180;
  return Math.round((out === -180 ? 180 : out) * 10) / 10;
};

/**
 * 拖骨写姿态（B7e）：覆盖当前时刻就改那块，没有就新建一块。
 *
 * 为什么不做"永远新建"：在一个已经有 `pose:fore` 的段里每拖一次都加一条，
 * 几下手势之后文件里就有七八块同骨行为，同刻冲突与"哪块才算数"立刻变成谜。
 * 为什么不做"永远改最近一块"：上一块在 0-0.8、人现在在 t=2 拖，改那段等于
 * 偷偷改了前半段的画面——必须落在人此刻看的时刻上。
 */
export function setPose(clip: Clip, pose: PoseSet): Clip {
  if (!Number.isFinite(pose.deg)) throw new EditError(`姿态角不是有限数（${pose.deg}）`);
  const action = `pose:${pose.bone}`;
  const covering = clip.behaviors.filter(
    (behavior) =>
      behavior.id === pose.instance && behavior.action === action && behavior.at <= pose.at && pose.at <= behavior.at + behavior.dur,
  );

  if (covering.length > 1) {
    throw new EditError(
      `实例 "${pose.instance}" 的 ${action} 在 ${pose.at}s 有 ${covering.length} 块（${covering
        .map((item) => item.bid)
        .join(' / ')}）同时生效：先删掉一块再拖`,
    );
  }
  if (covering.length === 1) {
    const only = covering[0] as Behavior;
    return patchBehavior(clip, only.bid, { params: { deg: wrapDeg(pose.deg) } });
  }

  const dur = pose.dur ?? 0.3;
  if (!(dur > 0)) throw new EditError(`新建姿态块的长度必须大于 0（${dur}）`);
  const behavior: Behavior = {
    bid: nextBid(clip),
    id: pose.instance,
    action,
    at: round4(pose.at),
    dur,
    params: { deg: wrapDeg(pose.deg) },
  } as Behavior;
  const result: Clip = { ...clip, behaviors: [...clip.behaviors, behavior] };
  // 新建块最容易撞上"下一块的起点在前一块末尾之前"，同刻冲突在这里就断。
  assertNoConflicts(result);
  return result;
}
