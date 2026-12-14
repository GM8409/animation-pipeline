// 跨段承接（carry）：这一段开头，从上一段收尾那一刻接着演。
//
// 为什么是这个形状：`evaluateAt` 只读一段（那是 `callHash` 与纯函数的地基），所以"上一段的末态"
// 不能塞进它的账本，只能当成**初值**递进来。于是 carry 就是一句话：
// 「求第 i 段的初值 = 求第 i−1 段在 duration 那一刻的全部状态」。
//
// 三条口径（2026-12-16 定）：
//   1. **只承接 `clip.entry` 里点名的 id**。entry 是"我这一段接着谁演"的显式声明，
//      没点名的实例就是本段杀青了——不靠"上一段有谁"去猜，猜错一次就是画面上多一个人。
//   2. **本段自己的 `appear` 盖掉初值**。carry 进来的实例在本段再写一条 appear，等于重新入场
//      （换位置、换透明度），这是允许的，也是"从别处接回来"的唯一写法。
//   3. **不承接退出动画**：`exit.kind = 'fade'` 还没实现，段尾状态一律按"还在、还亮着"算。
//      exit 一落地，这里改成"求段尾减 exit.dur 那一刻"即可，接口不变。
//
// 缓存：`stage.clips` 这个数组在每次 `/scene` 之后是新引用（不可变更新），所以拿它当 WeakMap 的键
// 既能命中同一工程的连续帧（播放时每帧都要），又不会在换工程后读到旧值。
import type { Clip } from '../contract/schema/clip.ts';
import type { Mark } from '../contract/schema/project.ts';
import { DEFAULT_MARKS } from '../contract/schema/project.ts';
import { buildLedger } from './ledger.ts';
import { evaluateAt } from './evaluate.ts';
import type { InstanceState } from './evaluate.ts';

const EMPTY: ReadonlyMap<string, InstanceState> = new Map();

/** 每个 clips 数组的"第 i 段收尾状态"。键是数组引用，换工程/改盘都会换一份。 */
const tails = new WeakMap<readonly Clip[], Map<number, readonly InstanceState[]>>();

function cacheOf(clips: readonly Clip[]): Map<number, readonly InstanceState[]> {
  const hit = tails.get(clips);
  if (hit !== undefined) return hit;
  const fresh = new Map<number, readonly InstanceState[]>();
  tails.set(clips, fresh);
  return fresh;
}

/** 第 index 段收尾（t = duration）那一刻的全部实例状态。 */
function tailOf(clips: readonly Clip[], index: number, marks: readonly Mark[]): readonly InstanceState[] {
  const cache = cacheOf(clips);
  const hit = cache.get(index);
  if (hit !== undefined) return hit;
  const clip = clips[index];
  if (clip === undefined) return [];
  const tail = evaluateAt(buildLedger(clip), clip.duration, { marks, seed: seedsOf(clips, index, marks) });
  cache.set(index, tail);
  return tail;
}

/**
 * 第 index 段开头的初值：上一段收尾状态里，**本段 entry 点名的那些**。
 *
 * 只挑 entry 是想让"没接住的实例"在数据上就是不存在，而不是靠绘制时再过滤一次——
 * 过滤两次，两处的名单就会有一天不一致。
 */
export function seedsOf(
  clips: readonly Clip[],
  index: number,
  marks: readonly Mark[] = DEFAULT_MARKS,
): ReadonlyMap<string, InstanceState> {
  const clip = clips[index];
  if (clip === undefined || index <= 0 || clip.entry.length === 0) return EMPTY;
  const tail = tailOf(clips, index - 1, marks);
  if (tail.length === 0) return EMPTY;
  const wanted = new Set(clip.entry);
  const seeds = new Map<string, InstanceState>();
  for (const state of tail) {
    if (wanted.has(state.id)) seeds.set(state.id, state);
  }
  return seeds;
}

/** entry 里点名了、但上一段收尾时并不在场（典型：上一段把它 vanish 了，或者名字写错）。 */
export function missingCarry(clips: readonly Clip[], index: number, marks: readonly Mark[] = DEFAULT_MARKS): string[] {
  const clip = clips[index];
  if (clip === undefined || index <= 0) return [...(clip?.entry ?? [])];
  const seeds = seedsOf(clips, index, marks);
  return clip.entry.filter((id) => !seeds.has(id));
}

/**
 * 第 index 段收尾那一刻在场的人（按 id 排序）。
 *
 * 给段表的"接上一段"开关用：勾上时写进 `entry` 的名单就是这一份——**不让人手打 id**，
 * 手打错一个字母就是"这一段少一个人"，而那个人还在上一段末尾亮着，很难想到是名单的错。
 */
export function tailIdsOf(clips: readonly Clip[], index: number, marks: readonly Mark[] = DEFAULT_MARKS): string[] {
  if (index < 0 || index >= clips.length) return [];
  return tailOf(clips, index, marks)
    .map((state) => state.id)
    .sort();
}