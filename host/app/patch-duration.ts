// 改一段的时长（纯函数）：剪辑时"这段太赶"是最常有的第一诉求，而段长只存在 clip 上。
//
// **缩段必然撞到越界的块**，这里定的口径是"夹住"而不是"报错"：
//   · 行为块 / 字幕块：`at` 夹进段内、`dur` 截到 `段尾 - at`，最短留 `MIN_DUR`；
//   · 取景块：`at` 夹到段尾（取景块本身没有 dur）。
// 报错的手感是"我改个数字，你让我先自己删块"，而夹住是可解释的：块就停在段尾。
//
// 夹完之后仍然要过 `assertNoConflicts`：两条块被压到同一时刻是真实可能（同实例同键），
// 那时候必须吵——静默留下两块同时生效的 `move`，画面是"给谁都不对"。
import type { Clip } from '../../contract/schema/clip.ts';
import type { CamBlock, TextBlock } from '../../contract/schema/channel.ts';
import { camChannelOf, textChannelOf } from '../../runtime/channels.ts';
import { assertNoConflicts } from '../../runtime/conflict.ts';
import round4 from '../../runtime/round.ts';
import { EditError } from './patch.ts';

/** 缩到段尾时给块留的最短长度：再短就点不中，也不够看。 */
const MIN_DUR = 0.05;

/** 一段最少多长：0.2s 以下连一帧动画都排不下（而且块全被夹成 MIN_DUR）。 */
export const MIN_CLIP = 0.2;

const squeeze = (at: number, dur: number, limit: number): { at: number; dur: number } => {
  const nextAt = Math.min(at, Math.max(0, limit - MIN_DUR));
  const nextDur = Math.max(MIN_DUR, Math.min(dur, limit - nextAt));
  return { at: round4(nextAt), dur: round4(nextDur) };
};

export interface DurationResult {
  readonly clip: Clip;
  /** 被夹住的块数（行为块 + 字幕块）：回执要说出来，否则人会以为"缩段什么都没变"。 */
  readonly squeezed: number;
}

export function setClipDuration(clip: Clip, duration: number): DurationResult {
  if (!Number.isFinite(duration)) throw new EditError(`段长不是有限数（${duration}）`);
  const next = round4(duration);
  if (next < MIN_CLIP) throw new EditError(`一段至少 ${MIN_CLIP}s（给的是 ${next}s）`);
  if (next === clip.duration) throw new EditError('段长没变：不该产生一条命令');

  // 拉长不动任何块（块的位置是绝对值，段尾往外推只是多了空白）。
  if (next > clip.duration) return { clip: { ...clip, duration: next }, squeezed: 0 };

  let squeezed = 0;
  const behaviors = clip.behaviors.map((behavior) => {
    if (behavior.at + behavior.dur <= next) return behavior;
    const span = squeeze(behavior.at, behavior.dur, next);
    squeezed += 1;
    return { ...behavior, at: span.at, dur: span.dur };
  });

  const cam = camChannelOf(clip);
  const text = textChannelOf(clip);
  const channels = clip.channels.map((channel) => {
    if (channel === cam) {
      const blocks: CamBlock[] = channel.blocks.map((block) => {
        if (block.at <= next) return block;
        squeezed += 1;
        return { ...block, at: next };
      });
      return { ...channel, blocks };
    }
    if (text !== null && channel === text) {
      const blocks: TextBlock[] = channel.blocks.map((block) => {
        if (block.at + block.dur <= next) return block;
        const span = squeeze(block.at, block.dur, next);
        squeezed += 1;
        return { ...block, at: span.at, dur: span.dur };
      });
      return { ...channel, blocks };
    }
    return channel;
  });

  const result: Clip = { ...clip, duration: next, behaviors, channels };
  assertNoConflicts(result);
  return { clip: result, squeezed };
}