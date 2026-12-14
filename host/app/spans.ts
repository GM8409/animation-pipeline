// 段的世界位置：`clip.duration` 一段接一段排（与 `runtime/render.ts::clipAt` 同一条算法）。
//
// 为什么要单独一个函数：`clipAt` 只回答"t 落在哪一段、段内多少"，而剪辑页要的是
// "每一段从哪开始"——段条（chips）靠它画、点段跳转靠它算 `seek` 的全局时刻。
// 两处若各算一遍，段条上"body 从 4.0 开始"和播放头停在 body 的第 0 秒就会错一个累加误差。
import type { Secs } from '../../contract/types.ts';

export interface ClipSpan {
  readonly id: string;
  readonly start: Secs;
  readonly duration: Secs;
}

export function spansOf(clips: readonly { readonly id: string; readonly duration: Secs }[]): ClipSpan[] {
  const spans: ClipSpan[] = [];
  let start = 0;
  for (const clip of clips) {
    spans.push({ id: clip.id, start, duration: clip.duration });
    start += clip.duration;
  }
  return spans;
}

/** 段内时刻 → 全局时刻（反过来用 `clipAt`）。 */
export function globalOf(span: ClipSpan, local: number): Secs {
  return span.start + Math.min(Math.max(local, 0), span.duration);
}
