// 播放头定位：指针横坐标 → 段内时刻。
//
// 抽成纯函数有两个原因：一是能单测（不用真 DOM 布局），二是戏剧性地省事——时间轴的
// 刻度和行为块共用同一个 `pxPerSec`，这里也用它，三处不会各算各的。
//
// 取整到毫秒：拖动播放头时指针每动 1px 就变一次 `t`，若原样存 `0.4873012...`，
// 检查器和时钟上会跳一堆小数位，人读不出有用信息。毫秒级足够手测定位。

export const MIN_SEEK = 0;

/** 指针在轨道上的横坐标 → `[0, duration]` 内的时刻（毫秒取整）。 */
export function localOfPointer(clientX: number, trackLeft: number, pxPerSec: number, duration: number): number {
  if (!(pxPerSec > 0)) throw new Error(`每秒像素必须大于 0，收到 ${pxPerSec}`);
  const raw = (clientX - trackLeft) / pxPerSec;
  const clamped = Math.min(Math.max(raw, MIN_SEEK), Math.max(duration, 0));
  return Math.round(clamped * 1000) / 1000;
}
