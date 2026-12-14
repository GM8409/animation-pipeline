// 2026-12-14 · channel 的读口：宿主只从这里拿 cam，不再直接摸 `clip.channels`
//
// 为什么要有这一层：cam 从“Clip 上的专用轨”变成“channels 里的一条”之后，宿主里所有
// “取第 0 条 / 找叫 cam 的那条 / 换掉它的块”都会重复一遍。收敛成三个函数，schema 改了只改这里。
//
// 这里不排序、不校验：顺序与“恰好一条 cam”都由 `ClipSchema` 在加载期保证；
// 运行期再排一次会让“文件里的书写顺序”与“求值顺序”不一致（B4 前置结论 4）。
import type { Clip } from '../contract/schema/clip.ts';
import type { CamBlock, CamChannel, TextBlock, TextChannel } from '../contract/schema/channel.ts';

/** 这一段的取景 channel。schema 保证恰好一条；手工拼的 Clip 在测试里会在这里早报。 */
export function camChannelOf(clip: Clip): CamChannel {
  const channels = clip.channels.filter((channel) => channel.channel === 'cam');
  const first = channels[0];
  if (first === undefined) throw new Error(`clip "${clip.id}" 没有 cam channel：没有取景就没有画面`);
  if (channels.length > 1) throw new Error(`clip "${clip.id}" 有 ${channels.length} 条 cam channel：取景只能有一个答案`);
  return first;
}

/** 取景块（按文件顺序）。给 `camAt` 与关键帧轨用；块比 `{at, rect}` 多一个 `bid`。 */
export function camBlocksOf(clip: Clip): readonly CamBlock[] {
  return camChannelOf(clip).blocks;
}

/** 换掉取景块，别的 channel 原样保留（加 / 改 / 删关键帧都走这一个口）。 */
export function withCamBlocks(clip: Clip, blocks: readonly CamBlock[]): Clip {
  const cam = camChannelOf(clip);
  return {
    ...clip,
    channels: clip.channels.map((channel) => (channel === cam ? { ...cam, blocks: [...blocks] } : channel)),
  };
}

/** 这一段的字幕 channel；没有就是 `null`（字幕可有可无，不像 cam 缺了就没画面）。 */
export function textChannelOf(clip: Clip): TextChannel | null {
  return clip.channels.find((channel): channel is TextChannel => channel.channel === 'text') ?? null;
}

/** 字幕块（按文件顺序 = 渲染顺序）。 */
export function textBlocksOf(clip: Clip): readonly TextBlock[] {
  return textChannelOf(clip)?.blocks ?? [];
}

/**
 * 换掉字幕块。这里**顺手处理"还没有字幕轨"**：第一次加字幕块时补一条 `text` channel，
 * 免得每个调用方都记一遍"先看看有没有那条轨"——那是最容易漏的一处分支。
 *
 * 传空数组 = 清空块，但**保留那条轨**：轨在不在不影响画面，删了又建会让 channel id 漂。
 */
export function withTextBlocks(clip: Clip, blocks: readonly TextBlock[], id = 'subs'): Clip {
  const text = textChannelOf(clip);
  if (text !== null) {
    return { ...clip, channels: clip.channels.map((channel) => (channel === text ? { ...text, blocks: [...blocks] } : channel)) };
  }
  return { ...clip, channels: [...clip.channels, { id, channel: 'text', blocks: [...blocks] }] };
}
