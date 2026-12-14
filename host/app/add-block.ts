// 「加一块」的默认值：动作选定之后，参数得先有个能过 schema、也能看出点东西的初值。
//
// 为什么默认值放在这一层：`patch.ts` 只管"能不能落"，它不该知道"人在 t=1.2 选中了实例、
// 想要一个往右下走的 move"。默认值要的是**现场**——实例此刻在哪、多大，所以由调用方把
// 当前帧的 `InstanceView` 里的 `at` / `box` 递进来。
//
// 不做的事：不给 `derive`（要两根骨名）和 `point`（要目标）生默认块。它们的参数没有"合理猜测"，
// 猜出来的东西会落盘成一个看着像、其实无意义的块——那比不给入口更糟。
import type { Clip } from '../../contract/schema/clip.ts';
import { writesOf } from '../../runtime/conflict.ts';
import type { ImplementedVerb } from '../../contract/schema/verbs.ts';
import round4 from '../../runtime/round.ts';
import type { NewBehavior } from './patch-add.ts';

/** 现场：实例此刻的世界位置与尺寸（来自 `frameAt(t).instances`）。 */
export interface BlockSeed {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 屏幕上"加一块"下拉里能选的动作；顺序就是常用度。 */
export const ADDABLE_VERBS = ['move', 'morph', 'type', 'emphasize'] as const;
export type AddableVerb = (typeof ADDABLE_VERBS)[number];

/** 人话标签：下拉里显示中文，落盘还是英文动作名。 */
export const VERB_LABEL: Readonly<Record<AddableVerb, string>> = {
  move: '移动',
  morph: '变形',
  type: '打字',
  emphasize: '强调',
};

const DEFAULT_DUR = 0.6;

/**
 * 造一条待落的块（还没进 clip，过 `patch.ts::addBehavior` 才落盘）。
 *
 * 默认参数按"肉眼能看出变化"给：
 *   - `move`：往右下挪 1/4 个宽高——不动的话加块等于没加；
 *   - `morph`：宽高各放大 20%；
 *   - `type`：给一句占位字，改字走检查器的参数表；
 *   - `emphasize`：`{}`（schema 里 `level` 可省，省了就是"强调到底"）。
 */
export function blankBlockOf(action: AddableVerb, id: string, at: number, seed: BlockSeed): NewBehavior {
  const params: Record<string, unknown> =
    action === 'move'
      ? { to: { x: round4(seed.x + seed.w / 4), y: round4(seed.y + seed.h / 4) } }
      : action === 'morph'
        ? { to: { w: round4(seed.w * 1.2), h: round4(seed.h * 1.2) } }
        : action === 'type'
          ? { text: '文字' }
          : {};
  return { id, action, at: round4(Math.max(0, at)), dur: DEFAULT_DUR, params };
}

export const isAddableVerb = (value: string): value is AddableVerb => (ADDABLE_VERBS as readonly string[]).includes(value);

/** 这个实例在段内的"故事讲到哪了"：最后一块的末尾（没有块就是 0）。 */
function tailOf(clip: Clip, id: string): number {
  let tail = 0;
  for (const behavior of clip.behaviors) {
    if (behavior.id === id) tail = Math.max(tail, behavior.at + behavior.dur);
  }
  return tail;
}

/**
 * 一趟到底：默认值 + 顺延，交出一条可以直接落盘的块。
 * 拆成两句让调用方自己拼，等于让每个入口都记一遍"先 blank 再 free"这个顺序。
 *
 * **默认起点取 `max(播放头, 这个实例最后一块的末尾)`**（2026-12-15 夜）：手测时连点四个动词，
 * 播放头还在 0，四条块全叠在 0 秒那一格里——时间轴上看起来像只有一块，画面上也分不清谁在先。
 * 追加到"故事讲到哪"之后，连点就是一串；想并行仍然把 `at` 改回去。
 */
export function newBlockFor(clip: Clip, id: string, action: AddableVerb, at: number, seed: BlockSeed): NewBehavior {
  const blank = blankBlockOf(action, id, Math.max(at, tailOf(clip, id)), seed);
  const spot = freeStartOf(clip, id, action, blank.at, blank.dur);
  return { ...blank, at: spot.at, dur: spot.dur };
}

export interface Placement {
  readonly at: number;
  readonly dur: number;
  /** 为了让开已有块而顺延了（坞上要说一句，不然人以为点在播放头就落在那）。 */
  readonly moved: boolean;
}

/**
 * 找一个能落的位置：从播放头开始，若与同实例、写同一批键的块重叠，就顺延到它们末尾之后。
 *
 * 为什么要顺延而不是报错：加块是剪辑页最常用的动作，默认值撞上已有块（同一个实例两条 `move`
 * 覆盖同一段时间）几乎是必然的。让人"点了没反应、只得到一句冲突"是最坏的手感；
 * 顺延并把"已从 x 顺延到 y"说出来，人还能自己拖回去。
 *
 * 键的判据借 `writesOf`（D7 的那张表），不在这儿再抄一份组名。
 */
export function freeStartOf(clip: Clip, id: string, action: string, wanted: number, dur: number): Placement {
  const keys = new Set(writesOf(action).keys);
  const blocking = clip.behaviors
    .filter((behavior) => behavior.id === id)
    .map((behavior) => ({ behavior, keys: writesOf(behavior.action, behavior.params).keys }))
    .filter((entry) => entry.keys.some((key) => keys.has(key)));
  let at = Math.max(0, wanted);
  let moved = false;
  for (let round = 0; round < 4; round += 1) {
    const hit = blocking.filter((entry) => entry.behavior.at < at + dur && at < entry.behavior.at + entry.behavior.dur);
    if (hit.length === 0) break;
    at = Math.max(...hit.map((entry) => entry.behavior.at + entry.behavior.dur));
    moved = true;
  }
  const limit = clip.duration;
  // 后面挤到放不下最短块（段尾 0.2s 都不剩）：回到段首找空档。
  // 不这么兜的话 `fit` 会硬挤出 0.2 的块、整块越出段长，落盘被 schema 打回——
  // 手测里表现成"点了加块、回执是报错"，最难看的那种失败。
  if (at + MIN_DUR > limit) {
    const gap = firstGap(blocking, dur, limit);
    if (gap !== null) return { at: round4(gap.at), dur: round4(gap.dur), moved: true };
    return { at: round4(Math.max(0, limit - MIN_DUR)), dur: round4(Math.min(MIN_DUR, limit)), moved: true };
  }
  const fit = Math.max(MIN_DUR, limit - at);
  return { at: round4(at), dur: round4(Math.min(dur, fit)), moved };
}

/** 段里最短的块：再短就点不中，也不够看。 */
const MIN_DUR = 0.2;

/**
 * 段首往后第一个放得下的空档（只避让写同一批键的块）。
 * 找不到就返回 null——调用方贴着段尾塞一个最短块，让 `addBehavior` 去吵。
 */
function firstGap(
  blocking: readonly { behavior: { at: number; dur: number } }[],
  dur: number,
  limit: number,
): { at: number; dur: number } | null {
  const sorted = [...blocking].sort((a, b) => a.behavior.at - b.behavior.at);
  let cursor = 0;
  for (const entry of sorted) {
    const room = entry.behavior.at - cursor;
    if (room >= MIN_DUR) return { at: cursor, dur: Math.min(dur, room) };
    cursor = Math.max(cursor, entry.behavior.at + entry.behavior.dur);
  }
  const room = limit - cursor;
  return room >= MIN_DUR ? { at: cursor, dur: Math.min(dur, room) } : null;
}
