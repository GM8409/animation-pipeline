// B2b · 同轨同刻冲突检测（B9 / D7）：writes 交集非空即报错
//
// 三条口径，写死在文件头：
//   1. **加载期算一次，不求值每帧算。** 行为数上百时两两比较是 O(n²)，而这件事
//      只跟 clip 有关、与 t 无关——每帧重算是把"文档错了"当成"这一帧算不出来"报。
//   2. **半开区间 `[at, at+dur)`。** `appear` 结束在 0.4、`move` 从 0.4 开始，这是
//      最常见的"接上"，不是冲突。用闭区间判，所有自然衔接都会红。
//   3. **粒度是 `structure:<骨id>`，不是整组。** 两只手同刻各转各的必须放行
//      （todo-3 前置发现 3）；骨名从 `pose:<骨>` 的 action 名解析。
import type { Clip } from '../contract/schema/clip.ts';
import { normalizeClip } from '../contract/schema/clip.ts';
import type { Behavior } from '../contract/schema/behavior.ts';
import { isExistence } from '../contract/life.ts';
import { VERB_WRITES } from '../contract/types.ts';

export interface Conflict {
  /** 两条行为的 `bid`：报错必须指到块，不是"这一刻有冲突"。 */
  readonly a: string;
  readonly b: string;
  /** 相交的键：普通组就是组名，`structure` 细到 `structure:<骨id>`。 */
  readonly group: string;
}

export class ConflictError extends Error {
  readonly conflicts: readonly Conflict[];

  constructor(clipId: string, conflicts: readonly Conflict[]) {
    const detail = conflicts
      .map((c) => `${c.a} 与 ${c.b} 都写 ${c.group}`)
      .join('；');
    super(`clip "${clipId}" 有 ${conflicts.length} 处同刻冲突：${detail}`);
    this.name = 'ConflictError';
    this.conflicts = conflicts;
  }
}

/**
 * 一条行为写哪些键。
 *
 * - 通用动词查 D7 的表，键 = 组名；
 * - **`derive` 细到骨**（`structure:<to>`）：它和 `pose:<骨>` 写的是同一格，
 *   整组判会让"派生与转骨同刻"漏报——D7 的粒度口径要求展开到骨；
 * - `pose:<骨>` 是 fig 派生出来的能力（H2.2），写 `structure`，键细到骨；
 * - **其余（素材自定义能力，如 code 原型的 `pulse`）返回空**——判不了就不判，
 *   但 `unjudged` 会把它们列出来，免得"没报错"被当成"检查过了"。
 */
export function writesOf(
  action: string,
  params?: Readonly<Record<string, unknown>>,
): { keys: readonly string[]; judged: boolean } {
  if (action === 'derive') {
    const to = params?.['to'];
    // 参数还没过 schema（加载期冲突检查跑在 validate 之后，但内存对象也会进这里）：
    // 拿不到 `to` 就退回整组，宁可判宽也不假装"没冲突"。
    return { keys: [typeof to === 'string' && to !== '' ? `structure:${to}` : 'structure'], judged: true };
  }

  const groups = VERB_WRITES[action];
  if (groups !== undefined) return { keys: groups, judged: true };

  if (action.startsWith('pose:')) {
    const bone = action.slice('pose:'.length);
    if (bone !== '') return { keys: [`structure:${bone}`], judged: true };
  }
  return { keys: [], judged: false };
}

const endsAt = (behavior: Behavior): number => behavior.at + behavior.dur;

/**
 * 浮点尘：`0.4 + 0.8` 是 `1.2000000000000002`，于是"在 1.2 接上"会被判成相交。
 *
 * 这不是放宽判据：块时刻都过了 `round4`（小数点后四位），人和字典里的"接上"就是相等。
 * 容差取 1e-9，比 `round4` 的粒度小七个数量级，只吃浮点误差，吃不掉真正的重叠。
 */
const DUST = 1e-9;

/**
 * 找出全部冲突。按 `id` 分桶、桶内按 `at` 排序后扫描。
 *
 * **相交判据只有一条：`b.at < endsAt(a)`。** 排序保证 `a.at <= b.at`，而 `b.dur > 0`
 * 保证 `endsAt(b) > a.at`，所以"半开区间相交"与这一个比较等价。
 * 不再另写一个 `overlaps()`：两条并列的判据里，只要有一条是"更宽"的，另一条就永远测不到
 * （第一版就是这么写的，把判据改成闭区间，18 条用例一条都没红）。
 */
export function conflictsOf(input: Clip): readonly Conflict[] {
  const clip = normalizeClip(input);
  const lanes = new Map<string, Behavior[]>();
  for (const behavior of clip.behaviors) {
    // 存在块给出的是初值/寿命，不是"整段寿命都在写 position/opacity"的并发动作；
    // 把它算进区间冲突会让每条 move 都跟自己的存在块冲突。
    if (isExistence(behavior) || behavior.action === 'vanish') continue;
    const lane = lanes.get(behavior.id);
    if (lane === undefined) lanes.set(behavior.id, [behavior]);
    else lane.push(behavior);
  }

  const conflicts: Conflict[] = [];
  for (const behaviors of lanes.values()) {
    const sorted = [...behaviors].sort((a, b) => a.at - b.at);
    for (let i = 0; i < sorted.length; i += 1) {
      const a = sorted[i];
      if (a === undefined) continue;
      const aKeys = writesOf(a.action, a.params).keys;
      if (aKeys.length === 0) continue;
      const end = endsAt(a);

      for (let j = i + 1; j < sorted.length; j += 1) {
        const b = sorted[j];
        if (b === undefined) continue;
        // 半开区间：`b.at === end` 是"接上"，不是冲突。改成 `<=` 会让所有自然衔接变红。
        if (b.at >= end - DUST) break;

        const bKeys = writesOf(b.action, b.params).keys;
        if (bKeys.length === 0) continue;

        for (const key of aKeys) {
          if (bKeys.includes(key)) conflicts.push({ a: a.bid, b: b.bid, group: key });
        }
      }
    }
  }

  return conflicts;
}

/** 加载期入口：有冲突就抛 `ConflictError`（带 `conflicts`，给编辑器逐条跳转用）。 */
export function assertNoConflicts(clip: Clip): void {
  const conflicts = conflictsOf(clip);
  if (conflicts.length > 0) throw new ConflictError(clip.id, conflicts);
}

/** 判不了的行为名：`writesOf` 返回 judged=false 的那些，去重后按首次出现排序。 */
export function unjudgedActions(clip: Clip): readonly string[] {
  const names: string[] = [];
  for (const behavior of clip.behaviors) {
    if (writesOf(behavior.action).judged) continue;
    if (!names.includes(behavior.action)) names.push(behavior.action);
  }
  return names;
}
