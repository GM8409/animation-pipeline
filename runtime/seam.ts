// 接缝：段尾的淡出（`exit.kind = 'fade'`）。
//
// 为什么现在做：跨段承接一接上，"段尾怎么过去"就成了看得见的事——demo 的 intro 写的就是
// `{kind:'fade', dur:0.3}`，而在这之前它一直被当成 `cut`（整帧硬切），数据里写着却没人读，
// 比没写更糟：改 `dur` 看不出任何变化。
//
// 口径两条：
//   · 淡出是**像素**的事，不进 `callHash`（与 `dim` / 标注箭头同一条纪律）。它是"怎么合成"，
//     不是"这一刻舞台上有什么"——进了 hash 会让基线帧随出口参数漂；
//   · 淡到**工程底色**，不是淡到黑：背景由 `project.background` 决定，压成黑等于替人换了底色。
import type { Clip } from '../contract/schema/clip.ts';

/**
 * 这一刻的整体不透明度乘数。`cut` 恒为 1；`fade` 在最后 `dur` 秒从 1 线性降到 0。
 *
 * `local` 超段尾也不外推（预览播放头贴边时拿到 1.0001 会算出负数 alpha）。
 */
export function seamFadeOf(clip: Clip, local: number): number {
  const exit = clip.exit;
  if (exit.kind !== 'fade') return 1;
  const dur = exit.dur;
  if (dur <= 0) return 1;
  const start = clip.duration - dur;
  if (local <= start) return 1;
  if (local >= clip.duration) return 0;
  return 1 - (local - start) / dur;
}