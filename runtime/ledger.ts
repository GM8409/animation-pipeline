// B1b · 实例账本：只从 clip 重建，中间不许缓存（todo-2 已知坑 2）
//
// 账本不是"状态"，是**索引**：这一段里有哪些实例、各自有哪些行为、按什么顺序。
// 缓存一加，`callHash` 就会在"结构回退"时漂——回退后账本里还留着上一版的实例。
//
// 形状（arch-1.7 D3 / B8）：`clip.behaviors` 是唯一正文，实例表由它派生：
//   出现过的 id ∪ 上一段 carry 过来的 id。
import type { Clip } from '../contract/schema/clip.ts';
import { normalizeClip } from '../contract/schema/clip.ts';
import type { Behavior } from '../contract/schema/behavior.ts';
import { IMPLEMENTED_VERBS, isImplementedVerb } from '../contract/schema/verbs.ts';

export interface Lane {
  readonly id: string;
  /** 按 `at` 升序；同一刻保持文件里的先后（稳定排序，求值顺序才可复现）。 */
  readonly behaviors: readonly Behavior[];
}

export interface Ledger {
  readonly clip: string;
  readonly lanes: readonly Lane[];
  /** 从上一段接过来的 id：这一段可能一条行为都没有，但实例仍在（B8 / carry）。 */
  readonly carried: readonly string[];
  /** 这一批还不求值的动词名（`type` / `emphasize` …），去重后按首次出现排序。 */
  readonly pending: readonly string[];
  laneOf(id: string): Lane | undefined;
}

/**
 * 加载期校验：已实现动词的参数必须过各自 schema。
 *
 * 为什么放在建账本时而不是求值时：一条 `move` 写了 `to:{slot}`，如果拖到渲染才报，
 * 报错点会落在"某帧画到一半"，而真正该改的是 `clip.json` 里那一行。
 */
export function assertVerbParams(clip: Clip): void {
  for (const behavior of clip.behaviors) {
    if (!isImplementedVerb(behavior.action)) continue;
    const parsed = IMPLEMENTED_VERBS[behavior.action].safeParse(behavior.params);
    if (parsed.success) continue;
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(根)'}: ${issue.message}`)
      .join('；');
    throw new Error(
      `clip "${clip.id}" 的行为 "${behavior.bid}"（${behavior.action}）参数不合法：${detail}`,
    );
  }
}

/**
 * 同一刻的动词次序。`appear` 是"出生"，必须排在写同一实例的其它动词之前：
 * 否则 `move` 先跑时 `exists` 还是 false，它会被**静默跳过**——一条行为凭空消失，
 * 而账本的 `pending` 里也不会有它（那列只记未实现的动词）。
 *
 * 只给 `appear` 定 0，其余默认 1、彼此按文件顺序：两条 `move` 同刻是真冲突，
 * 该由 B2 的冲突检测报出来，不在这里靠排序掩盖。
 */
const VERB_RANK: Readonly<Record<string, number>> = { appear: 0 };
const rankOf = (behavior: Behavior): number => VERB_RANK[behavior.action] ?? 1;

/** 每个实例一条轨：桶内按 `at` 排序，同刻先按动词次序、再按文件顺序（稳定）。 */
export function buildLedger(input: Clip): Ledger {
  // 旧工程（lifecycle 缺省）先迁成存在语义再建账：求值器只认一种口径（appear=存在块）。
  const clip = normalizeClip(input);
  assertVerbParams(clip);

  const lanes = new Map<string, Behavior[]>();

  for (const id of clip.entry) lanes.set(id, []);
  for (const behavior of clip.behaviors) {
    const lane = lanes.get(behavior.id);
    if (lane === undefined) lanes.set(behavior.id, [behavior]);
    else lane.push(behavior);
  }

  const pending: string[] = [];
  for (const behavior of clip.behaviors) {
    if (isImplementedVerb(behavior.action)) continue;
    if (!pending.includes(behavior.action)) pending.push(behavior.action);
  }

  const ordered: Lane[] = [...lanes.entries()].map(([id, behaviors]) => ({
    id,
    behaviors: [...behaviors].sort((a, b) => a.at - b.at || rankOf(a) - rankOf(b)),
  }));

  return {
    clip: clip.id,
    lanes: ordered,
    carried: [...clip.entry],
    pending,
    laneOf: (id) => ordered.find((lane) => lane.id === id),
  };
}
