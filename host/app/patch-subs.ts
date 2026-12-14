// 字幕块的增 / 改 / 删（纯函数，落盘之前唯一该动 `channels` 里 text 那一条的地方）
//
// 与 `patch.ts` 的分工：那个文件管行为块（`behaviors`），这个只管字幕块。两边都不许
// 直接摸 `clip.channels`——读写都过 `runtime/channels.ts` 的三个口。
//
// 三条约束在这里断，不留给写盘去报 400：
//   1. `bid` 必须存在（改 / 删）；
//   2. `at ≥ 0`、`dur > 0`；
//   3. 整块不能越出段尾——拖到末尾时**夹住**，不报错。拖出一半报错的手感比夹住差得多，
//      而"夹住"是可见的：块停在段尾，人一看就知道到头了。
//
// **不排序**：字幕的书写顺序就是渲染顺序（重叠时后写的盖在上面）。拖一块到另一块前面
// 就真的是前面，文件顺序跟着改——但不动别的块的位置。
import type { Clip } from '../../contract/schema/clip.ts';
import type { TextBlock } from '../../contract/schema/channel.ts';
import { textBlocksOf, withTextBlocks } from '../../runtime/channels.ts';
import round4 from '../../runtime/round.ts';
import { EditError } from './patch.ts';

/** 新加一块字幕要的东西。`dur` 缺省 1.5s（一句话的手感），夹在段尾。 */
export interface NewSub {
  readonly at: number;
  readonly dur?: number;
  readonly text?: string;
}

/** 改一块字幕：只给要改的字段，其余原样。`size` / `color` 给 0 / 空串 = 删掉这个字段（回缺省）。 */
export interface SubPatch {
  readonly at?: number;
  readonly dur?: number;
  readonly text?: string;
  readonly size?: number;
  readonly color?: string;
  readonly place?: 'bottom' | 'middle' | 'top';
}

const DEFAULT_DUR = 1.5;

/** 下一个 `s<N>`：与 `nextBid` 同一纪律（取最大号 +1，删过也不撞），只是前缀不同。 */
export function nextSubBid(clip: Clip): string {
  let max = 0;
  for (const block of textBlocksOf(clip)) {
    const matched = /^s(\d+)$/.exec(block.bid);
    if (matched !== null) max = Math.max(max, Number(matched[1]));
  }
  return `s${max + 1}`;
}

/** 把 `at` 夹进 `[0, duration - dur]`；段比块还短时退化为"从 0 开始、块占满整段"。 */
function fit(clip: Clip, at: number, dur: number): { readonly at: number; readonly dur: number } {
  const maxDur = clip.duration;
  const fixedDur = round4(Math.min(Math.max(dur, 0.05), maxDur));
  const fixedAt = round4(Math.min(Math.max(at, 0), Math.max(0, maxDur - fixedDur)));
  return { at: fixedAt, dur: fixedDur };
}

/** 加一块字幕：落在 `at`，长度缺省 1.5s，越段尾就夹住。返回新 clip（原对象不动）。 */
export function addSub(clip: Clip, sub: NewSub): Clip {
  if (!Number.isFinite(sub.at) || sub.at < 0) throw new EditError(`字幕的 at 不能为负（${sub.at}）`);
  const span = fit(clip, sub.at, sub.dur ?? DEFAULT_DUR);
  const block: TextBlock = { bid: nextSubBid(clip), at: span.at, dur: span.dur, text: sub.text ?? '' };
  return withTextBlocks(clip, [...textBlocksOf(clip), block]);
}

/**
 * 套样式。空值走 `delete` 而不是写成 `undefined`：文件里留一个 `"size": null` 只会让
 * zod 拒掉整份文档（`.strict()` + 数值），而"清空回缺省"是合法的编辑动作。
 */
function styled(block: TextBlock, patch: SubPatch): TextBlock {
  const next: TextBlock = { ...block };
  if (patch.text !== undefined) next.text = patch.text;
  if (patch.size !== undefined) {
    if (patch.size > 0) next.size = patch.size;
    else delete next.size;
  }
  if (patch.color !== undefined) {
    if (patch.color.trim() !== '') next.color = patch.color;
    else delete next.color;
  }
  if (patch.place !== undefined) next.place = patch.place;
  return next;
}

/** 改一块字幕。`text` 原样写（允许清空——空的字幕块在画面上不占位，但时间点还在）。 */
export function patchSub(clip: Clip, bid: string, patch: SubPatch): Clip {
  const blocks = textBlocksOf(clip);
  const index = blocks.findIndex((block) => block.bid === bid);
  if (index === -1) throw new EditError(`clip "${clip.id}" 里没有字幕块 "${bid}"：它可能已被删掉`);
  const current = blocks[index] as TextBlock;

  const dur = patch.dur === undefined ? current.dur : patch.dur;
  if (!(dur > 0)) throw new EditError(`字幕块 "${bid}" 的 dur 必须大于 0（${dur}）`);
  const at = patch.at === undefined ? current.at : patch.at;
  const span = fit(clip, at, dur);

  const next = blocks.map((block, i) =>
    i === index ? { ...styled(block, patch), at: span.at, dur: span.dur } : block,
  );
  return withTextBlocks(clip, next);
}

/** 删一块字幕：只删这一块，轨留着（轨在不在不影响画面，删了又建会让 id 漂）。 */
export function removeSub(clip: Clip, bid: string): Clip {
  const blocks = textBlocksOf(clip);
  const kept = blocks.filter((block) => block.bid !== bid);
  if (kept.length === blocks.length) throw new EditError(`clip "${clip.id}" 里没有字幕块 "${bid}"：它可能已被删掉`);
  return withTextBlocks(clip, kept);
}

/** 这一刻有没有字幕在播（坞用：让"当前这句"高亮，播放头一动就能看出对上了没有）。 */
export function subsCovering(clip: Clip, local: number): readonly TextBlock[] {
  return textBlocksOf(clip).filter((block) => local >= block.at - 1e-9 && local < block.at + block.dur - 1e-9);
}