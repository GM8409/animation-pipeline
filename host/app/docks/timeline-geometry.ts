// 时间轴的像素几何：刻度间隔、轨道宽度、播放头是否还在视野里。
//
// 为什么单独一件：这三条都是"坞多宽、一秒多长"的纯算术，跟 React 和 DOM 无关；
// 放进坞里会顶破 80 行，且没法单测。
// 2026-12-16 起因：段长拉到 20s 时，`px` 夹在下限 60，轨道 1200px 溢出 1008px 的坞，
// 而坞是 `overflow: visible` —— 尾段既看不见也点不到（手测里表现成"时间轴只有 16s"）。

/** 刻度间隔候选（秒）。太密读不了，太疏没有参照。 */
const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60] as const;

/** 两个刻度之间至少留这么多像素，标签才不会叠在一起。 */
const MIN_TICK_GAP = 44;

/**
 * 按 px/s 挑刻度间隔：从最细往上找，第一个满足"间隔 × px ≥ 44"的就是它。
 * 钉死 0.5 的老做法在 240px/s 时是 120px 一个标签（空得慌），在 60px/s 时是 30px 一个（挤成一团）。
 */
export function stepFor(pxPerSec: number): number {
  for (const step of STEPS) {
    if (step * pxPerSec >= MIN_TICK_GAP) return step;
  }
  return STEPS[STEPS.length - 1] ?? 60;
}

/** 轨道内容宽度：末尾留 16px，末刻度的标签不会被裁掉。 */
export function trackWidth(duration: number, pxPerSec: number): number {
  return duration * pxPerSec + 16;
}

/**
 * 让播放头留在视野里：只在它跑出去时把滚动条挪到"居中"。
 *
 * 不逐帧跟（播放中每帧 set scrollLeft 会让整个坞每帧布局），只在 seek 后调一次；
 * 已经看得见就不动，否则人手滚到哪儿都会被抢回去。
 */
export function keepInView(box: HTMLElement | null, x: number): void {
  if (box === null) return;
  const margin = 24;
  const left = box.scrollLeft;
  const right = left + box.clientWidth;
  if (x >= left + margin && x <= right - margin) return;
  box.scrollLeft = Math.max(0, x - box.clientWidth / 2);
}