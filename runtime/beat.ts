// 项目级节拍（节奏刻度）纯函数：整部片一份 Project.beats，单位是成片全局秒；渲染器不读它。
// 拍点只作为编辑期刻度和 PPT 页内拍点的分组依据：贴合 = 数值精确相等，磁吸只是拖动时的临时吸附。
import type { BeatMap, BeatMarker } from '../contract/schema/project.ts';

export const BEAT_EPS = 1e-4;
export const DEFAULT_BEAT_BPM = 120;

/** 拍点时刻统一保留 4 位小数（与 core-edit 的 round4 一致）。 */
export function beatRound(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

/** 拍点表的排序 / 去重副本；不改原对象。 */
export function normalizeBeatMap(beatMap: BeatMap): BeatMap {
  const seen = new Set<number>();
  const beats: BeatMarker[] = [];
  for (const beat of beatMap.beats) {
    const at = beatRound(beat.at);
    const key = Math.round(at * 1e4);
    if (seen.has(key)) continue;
    seen.add(key);
    const next: BeatMarker = { at };
    if (beat.intent !== undefined) next.intent = beat.intent;
    if (beat.note !== undefined) next.note = beat.note;
    if (beat.loop === true) next.loop = true;
    beats.push(next);
  }
  beats.sort((a, b) => a.at - b.at);
  const out: BeatMap = { beats };
  if (beatMap.bpm !== undefined) out.bpm = beatMap.bpm;
  return out;
}

/** 全片拍点时刻（升序、去重）。 */
export function beatTimesOf(beatMap: BeatMap | null | undefined): readonly number[] {
  if (beatMap === null || beatMap === undefined) return [];
  return normalizeBeatMap(beatMap).beats.map((beat) => beat.at);
}

/** 全片循环拍点时刻（升序、去重）。 */
export function loopBeatTimesOf(beatMap: BeatMap | null | undefined): readonly number[] {
  if (beatMap === null || beatMap === undefined) return [];
  return normalizeBeatMap(beatMap)
    .beats.filter((beat) => beat.loop === true)
    .map((beat) => beat.at);
}

/** 一次循环的播放区间 [start, end)；区间总是落在同一段 clip 内。 */
export interface BeatLoopRange {
  readonly start: number;
  readonly end: number;
}

/**
 * 从循环拍点推导循环区间：循环拍点 L → 同一片段内下一个拍点 R；没有下一个拍点则到片段末尾。
 * `boundaries` 是片段累计结束时刻（升序，允许不含 0 / duration；会自动补 0 和 duration）。
 * L 落在片段起点（或单段内）时属于该片段；落在片段末尾（无剩余时间）则忽略。
 */
export function beatLoopRanges(
  duration: number,
  beats: readonly number[],
  loopStarts: readonly number[],
  boundaries: readonly number[] = [],
): readonly BeatLoopRange[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const sortedBeats = [...new Set(beats.filter((t) => Number.isFinite(t)).map(beatRound))]
    .filter((t) => t >= -BEAT_EPS && t <= duration + BEAT_EPS)
    .map((t) => Math.min(Math.max(t, 0), duration))
    .sort((a, b) => a - b);
  const sortedLoops = [...new Set(loopStarts.filter((t) => Number.isFinite(t)).map(beatRound))].sort((a, b) => a - b);
  const cuts = [...new Set([0, duration, ...boundaries.filter((t) => Number.isFinite(t)).map(beatRound)])]
    .filter((t) => t >= 0 && t <= duration + BEAT_EPS)
    .map((t) => Math.min(Math.max(t, 0), duration))
    .sort((a, b) => a - b);
  const out: BeatLoopRange[] = [];
  for (const rawStart of sortedLoops) {
    if (rawStart < -BEAT_EPS || rawStart >= duration - BEAT_EPS) continue;
    const start = Math.min(Math.max(rawStart, 0), duration);
    const clipEnd = cuts.find((cut) => cut > start + BEAT_EPS) ?? duration;
    const endCap = Math.min(clipEnd, duration);
    const nextBeat = sortedBeats.find((beat) => beat > start + BEAT_EPS && beat <= endCap + BEAT_EPS);
    const end = nextBeat === undefined ? endCap : Math.min(nextBeat, endCap);
    if (end - start <= BEAT_EPS) continue;
    out.push({ start: beatRound(start), end: beatRound(end) });
  }
  return out;
}

/** 循环区间在累计播放 elapsed 秒后应停靠的时刻（[start, end) 回绕）。 */
export function beatLoopTimeAt(range: BeatLoopRange, elapsed: number): number {
  const span = range.end - range.start;
  if (!(span > 0)) return range.start;
  const safe = Number.isFinite(elapsed) ? Math.max(elapsed, 0) : 0;
  return range.start + (safe % span);
}

/**
 * 普通播放从 current 推进到 next 时应用循环区间：跨过循环区间终点就回绕到区间起点。
 * 逐拍播放不调用它（逐拍目标优先，能正常跳出循环）。
 */
export function beatLoopStep(ranges: readonly BeatLoopRange[], current: number, next: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(next) || next <= current) return next;
  for (const range of ranges) {
    const span = range.end - range.start;
    if (!(span > BEAT_EPS)) continue;
    if (current < range.start - BEAT_EPS) {
      if (next < range.end - 1e-6) continue;
      const over = Math.max(next - range.end, 0);
      return range.start + (over % span);
    }
    if (current < range.end - BEAT_EPS && next >= range.end - 1e-6) {
      const over = Math.max(next - range.end, 0);
      return range.start + (over % span);
    }
  }
  return next;
}

/** 按 BPM 生成从 0s 起、覆盖整部片的等间隔拍点；片尾整点不生成（不对末尾做无意义事件）。 */
export function generateBeatGrid(bpm: number, totalDuration: number): BeatMarker[] {
  if (!Number.isFinite(bpm) || bpm <= 0) throw new Error(`BPM 必须是正数（收到 ${String(bpm)}）`);
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) return [];
  const step = 60 / bpm;
  const beats: BeatMarker[] = [];
  for (let index = 0; ; index += 1) {
    const at = beatRound(index * step);
    if (at >= totalDuration - 1e-6) break;
    if (beats.length > 0 && Math.abs(beats[beats.length - 1]!.at - at) <= BEAT_EPS) continue;
    beats.push({ at });
    if (index > 1_000_000) break;
  }
  return beats;
}

/** 把整片拍点换算到某一段 clip 的局部绝对秒（落在 [0, duration] 内，含两端）。 */
export function beatTimesInClip(
  globalBeats: readonly number[],
  clipStart: number,
  duration: number,
): readonly number[] {
  const out: number[] = [];
  for (const raw of globalBeats) {
    if (!Number.isFinite(raw)) continue;
    if (raw < clipStart - 1e-6 || raw > clipStart + duration + 1e-6) continue;
    const local = beatRound(Math.min(Math.max(raw - clipStart, 0), duration));
    if (out.length > 0 && Math.abs(out[out.length - 1]! - local) <= BEAT_EPS) continue;
    out.push(local);
  }
  return out;
}

export interface ClipBeatSegment {
  readonly start: number;
  readonly duration: number;
}

/** 每段 clip 的局部拍点列表（按段顺序）；供 PPT / 预览 / 测试共用。 */
export function beatTimesByClip(
  segments: readonly ClipBeatSegment[],
  globalBeats: readonly number[],
): readonly (readonly number[])[] {
  let start = 0;
  return segments.map((segment) => {
    const local = beatTimesInClip(globalBeats, start, segment.duration);
    start += segment.duration;
    return local;
  });
}

export interface NearestBeat {
  readonly beat: number;
  /** at - beat：正数 = 事件比拍点晚，负数 = 早。 */
  readonly delta: number;
}

/** 距 at 最近的拍点；距离相等取更早的拍点。没有拍点返回 null。 */
export function nearestBeat(at: number, beats: readonly number[]): NearestBeat | null {
  let best: NearestBeat | null = null;
  for (const beat of beats) {
    if (!Number.isFinite(beat)) continue;
    const delta = at - beat;
    if (
      best === null ||
      Math.abs(delta) < Math.abs(best.delta) - 1e-9 ||
      (Math.abs(Math.abs(delta) - Math.abs(best.delta)) <= 1e-9 && beat < best.beat)
    ) {
      best = { beat, delta };
    }
  }
  return best;
}

/** 距 raw 在 tolerance 秒以内的最近拍点；不在范围返回 null。 */
export function snapTimeToBeat(raw: number, beats: readonly number[], tolerance: number): number | null {
  if (!Number.isFinite(raw) || tolerance < 0) return null;
  const near = nearestBeat(raw, beats);
  if (near === null) return null;
  return Math.abs(near.delta) <= tolerance + 1e-9 ? near.beat : null;
}

/**
 * 逐拍播放的目标时刻：当前之后（严格大于，容差 BEAT_EPS）的第一个拍点；
 * 后面没有拍点就落到 limit（片段 / 全片末尾）；已经在 limit 时从 0 重新算（与播放键到末尾重播一致）。
 * beats 需为升序（beatTimesOf / beatTimesInClip 的输出）。
 */
export function nextBeatTarget(current: number, beats: readonly number[], limit: number): number | null {
  if (!Number.isFinite(limit) || limit <= 0) return null;
  let base = Number.isFinite(current) ? Math.min(Math.max(current, 0), limit) : 0;
  if (base >= limit - BEAT_EPS) base = 0;
  for (const beat of beats) {
    if (!Number.isFinite(beat)) continue;
    if (beat >= limit - BEAT_EPS) break;
    if (beat > base + BEAT_EPS) return beat;
  }
  return limit > base + BEAT_EPS ? limit : null;
}

/**
 * 整片节拍轨拖动拍点时的吸附目标：每段 clip 的起点 / 终点，以及入口转场结束点（转场起点 = 段起点）。
 * 1 位重复已去重。
 */
export function beatBoundaryTargets(
  clips: readonly {
    readonly duration: number;
    readonly start: number;
    readonly transitionDur?: number;
  }[],
): readonly number[] {
  const set = new Set<number>();
  for (const clip of clips) {
    set.add(beatRound(clip.start));
    set.add(beatRound(clip.start + clip.duration));
    if (clip.transitionDur !== undefined && clip.transitionDur > 0) {
      set.add(beatRound(clip.start + clip.transitionDur));
    }
  }
  return [...set].sort((a, b) => a - b);
}