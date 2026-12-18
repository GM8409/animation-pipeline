// 段长下界 = 内容的真实尾巴（行为块 / 字幕块 / 取景块最晚结束处）。
//
// 2026-12-17：剪辑区把实例/行为拖出段尾时，块会悬在下一段头上、下一段却已经开演——
// 口径改成「实例超出 clip，clip 的时长自动延后」：任何写回的行为编辑都先把段长撑到盖住内容。
// 只延不缩：缩段是用户显式改时长（`setClipDuration` 会夹块），不在自动延后的语义里。
import type { Clip } from '../../contract/schema/clip.ts';
import { textBlocksOf } from '../../runtime/channels.ts';
import round4 from '../../runtime/round.ts';

/** 内容最晚结束的时刻（秒）。 */
function contentEndOf(clip: Clip): number {
  let end = clip.duration;
  for (const behavior of clip.behaviors) end = Math.max(end, behavior.at + behavior.dur);
  for (const block of textBlocksOf(clip)) end = Math.max(end, block.at + block.dur);
  for (const channel of clip.channels) {
    if (channel.channel !== 'cam') continue;
    for (const block of channel.blocks) end = Math.max(end, block.at);
  }
  return round4(end);
}

/** 把段长延到能盖住全部内容；没超出时原样返回同一个对象（调用方可按引用判断有没有延）。 */
export function coverContentEnd(clip: Clip): Clip {
  const end = contentEndOf(clip);
  return end > clip.duration ? { ...clip, duration: end } : clip;
}