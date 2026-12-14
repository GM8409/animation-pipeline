// 剪辑页姿态坞的纯算术：帧步进、此刻是哪个姿态块、当前角度是多少
//
// 片段没有帧率这个概念（`project` 里只有 output 尺寸），但逐帧调姿态需要一个步长：
// 固定 30fps。1/30 = 0.03333… 落在 round4 的 1e-4 精度里会攒误差，所以步进一律走
// `stepBy`（按帧号算，不按浮点累加），用完再 round4。
import type { Behavior } from '../../../contract/schema/behavior.ts';
import round4 from '../../../runtime/round.ts';

/** 一帧的秒数：坞里"上一帧 / 下一帧"的步长。 */
export const FRAME_SECONDS = 1 / 30;
const FRAMES_PER_SEC = 30;

/**
 * 往前走 `frames` 帧（负数往后）。不走到 0 之前：片子从 0 开始。
 *
 * 先落到帧号再换算回秒：`t + 1/30` 连着按 30 次会漂到 1.0000000000000002，
 * 而播放头与 `pose` 块的 `at` 都是 round4 的秒值——两边一漂就"看着在块里、判定在块外"。
 */
export function stepBy(t: number, frames: number): number {
  const frame = Math.round(t * FRAMES_PER_SEC) + frames;
  return round4(Math.max(0, frame / FRAMES_PER_SEC));
}

/** 一根骨的姿态块，摊平成坞里要读的四个字段。 */
export interface PoseSpan {
  readonly bid: string;
  readonly at: number;
  readonly dur: number;
  /** 相对静息角的增量（度）。 */
  readonly deg: number;
}

const degOf = (behavior: Behavior): number => {
  const params = behavior.params as { readonly deg?: unknown } | null | undefined;
  const value = Number(params?.deg ?? 0);
  return Number.isFinite(value) ? value : 0;
};

/** 某实例某根骨在本段里的姿态块，顺序沿用文件顺序（不排序：顺序是数据里写的样子）。 */
export function spansOf(behaviors: readonly Behavior[], instanceId: string, bone: string): PoseSpan[] {
  const action = `pose:${bone}`;
  const out: PoseSpan[] = [];
  for (const behavior of behaviors) {
    if (behavior.id !== instanceId || behavior.action !== action) continue;
    out.push({ bid: behavior.bid, at: behavior.at, dur: behavior.dur, deg: degOf(behavior) });
  }
  return out;
}

/** 此刻落在哪一块里（`[at, at+dur]` 闭区间，与 `setPose` 的覆盖判定同一口径）。 */
export function coveringOf(spans: readonly PoseSpan[], at: number): PoseSpan | null {
  let hit: PoseSpan | null = null;
  for (const span of spans) {
    if (span.at > at) continue;
    if (at > span.at + span.dur) continue;
    // 同时命中多块时取最靠后的那一块：坞只负责显示"写下去会改谁"，真冲突由 setPose 抛。
    if (hit === null || span.at > hit.at) hit = span;
  }
  return hit;
}

/**
 * 当前角度：最后一个"已经到点"的块的 deg（`at <= t`），与求值器编辑态同一口径
 * （`applyPose` 在 edit 下把已到点的块直接置成 params.deg，不插值）。
 *
 * 空档期不回落到 0：块走后画面保持最后一块的角度，坞里要带出的也是那个值，
 * 否则"看着 30°、写下去变 0°"。
 */
export function heldDegOf(spans: readonly PoseSpan[], at: number): PoseSpan | null {
  let last: PoseSpan | null = null;
  for (const span of spans) {
    if (span.at > at) continue;
    if (last === null || span.at > last.at) last = span;
  }
  return last;
}