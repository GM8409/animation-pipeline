// 项目级节拍（Project.beats）的编辑补丁：与片段编辑无关，只产出新 Project，由 ClipShell / CLIPLAB 走同一条写盘链。
import type { BeatMap, BeatMarker, Project } from '../../contract/schema/project.ts';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import { beatRound, DEFAULT_BEAT_BPM, generateBeatGrid, normalizeBeatMap } from '../../runtime/beat.ts';
import { autoClipBeats } from '../../runtime/film-ppt.ts';
import { ProjectEditError } from './clip-ops.ts';

export const BPM_MIN = 1;
export const BPM_MAX = 600;
/** 自动补拍认为「这里已经有拍点」的容差（秒）：与自动落拍聚类窗口一致，避免在已有拍点旁再补一颗双拍。 */
export const AUTO_BEAT_COVER_SEC = 0.08;

function checkedBpm(value: number): number {
  if (!Number.isFinite(value) || value < BPM_MIN || value > BPM_MAX) {
    throw new ProjectEditError(`BPM 需在 ${BPM_MIN}–${BPM_MAX} 之间（收到 ${String(value)}）`);
  }
  return beatRound(value);
}

function checkedTotal(total: number): number {
  if (!Number.isFinite(total) || total <= 0) {
    throw new ProjectEditError('成片还没有可用时长，先添加 clip 再加拍点');
  }
  return total;
}

function checkedAt(at: number, total: number, label = '拍点'): number {
  if (!Number.isFinite(at)) throw new ProjectEditError(`${label}时刻必须是有限数（收到 ${String(at)}）`);
  const limit = checkedTotal(total);
  if (at < -1e-6 || at > limit + 1e-6) {
    throw new ProjectEditError(`${label}时刻 ${at.toFixed(3)}s 超出片长 0–${limit.toFixed(3)}s`);
  }
  return beatRound(Math.min(Math.max(at, 0), limit));
}

function withBeats(project: Project, beatMap: BeatMap): Project {
  const normalized = normalizeBeatMap(beatMap);
  const out: Project = { ...project, beats: normalized };
  if (normalized.bpm === undefined) {
    const beatsOnly: BeatMap = { beats: normalized.beats };
    out.beats = beatsOnly;
  }
  return out;
}

function baseMap(project: Project): BeatMap {
  const current = project.beats;
  if (current === undefined) return { beats: [] };
  return current.bpm === undefined ? { beats: current.beats } : { bpm: current.bpm, beats: current.beats };
}

/** 改 BPM（只改网格参数，不重排已有拍点）；BPM 输入框实时预览也走它。 */
export function patchProjectBpm(project: Project, bpm: number): Project {
  const checked = checkedBpm(bpm);
  return withBeats(project, { ...baseMap(project), bpm: checked });
}

/** 按 BPM 重排整部片的等间隔网格（会覆盖手调拍点）。 */
export function patchProjectGenerateBeats(project: Project, bpm: number, totalDuration: number): Project {
  const checked = checkedBpm(bpm);
  const limit = checkedTotal(totalDuration);
  const beats = generateBeatGrid(checked, limit);
  return withBeats(project, { bpm: checked, beats });
}

/** 手动加一个拍点（全片全局秒）；重复时刻（±0.0001s）拒绝。 */
export function patchProjectAddBeat(project: Project, at: number, totalDuration: number): Project {
  const time = checkedAt(at, totalDuration);
  const current = baseMap(project);
  if (current.beats.some((beat) => Math.abs(beat.at - time) <= 1e-4)) {
    throw new ProjectEditError(`已经有拍点在 ${time.toFixed(3)}s 了`);
  }
  const beats: BeatMarker[] = [...current.beats, { at: time }];
  return withBeats(project, { ...current, beats });
}

/** 移动拍点（保留 intent / note）；目标时刻撞到别的拍点拒绝。 */
export function patchProjectMoveBeat(project: Project, from: number, to: number, totalDuration: number): Project {
  const current = baseMap(project);
  const index = current.beats.findIndex((beat) => Math.abs(beat.at - from) <= 1e-4);
  if (index < 0) throw new ProjectEditError(`没有找到 ${from.toFixed(3)}s 的拍点`);
  const time = checkedAt(to, totalDuration, '移动后拍点');
  const source = current.beats[index]!;
  if (Math.abs(source.at - time) <= 1e-4) return project;
  if (current.beats.some((beat, other) => other !== index && Math.abs(beat.at - time) <= 1e-4)) {
    throw new ProjectEditError(`${time.toFixed(3)}s 已经有拍点了`);
  }
  const beats = current.beats.map((beat, other) => (other === index ? { ...beat, at: time } : beat));
  return withBeats(project, { ...current, beats });
}

/** 删除一个拍点；清空后保留 bpm（若原本有），没有 bpm 则一并移除 beats 字段。 */
export function patchProjectRemoveBeat(project: Project, at: number): Project {
  const current = baseMap(project);
  const index = current.beats.findIndex((beat) => Math.abs(beat.at - at) <= 1e-4);
  if (index < 0) throw new ProjectEditError(`没有找到 ${at.toFixed(3)}s 的拍点`);
  const beats = current.beats.filter((_, other) => other !== index);
  return withBeats(project, { ...current, beats });
}

/** 把某个拍点设为 / 取消「循环拍点」；保留 intent / note。 */
export function patchProjectSetBeatLoop(project: Project, at: number, loop: boolean): Project {
  if (typeof loop !== 'boolean') throw new ProjectEditError('循环拍点开关必须是布尔值');
  const current = baseMap(project);
  const index = current.beats.findIndex((beat) => Math.abs(beat.at - at) <= 1e-4);
  if (index < 0) throw new ProjectEditError(`没有找到 ${at.toFixed(3)}s 的拍点`);
  const source = current.beats[index]!;
  if ((source.loop === true) === loop) return project;
  const beats = current.beats.map((beat, other) => {
    if (other !== index) return beat;
    if (loop) return { ...beat, loop: true };
    const { loop: _drop, ...rest } = beat;
    return rest;
  });
  return withBeats(project, { ...current, beats });
}

/** 清空拍点（保留 bpm；原本没有 bpm 就连 beats 字段一起移除）。 */
export function patchProjectClearBeats(project: Project): Project {
  const current = project.beats;
  if (current === undefined || current.beats.length === 0) return project;
  if (current.bpm !== undefined) return withBeats(project, { bpm: current.bpm, beats: [] });
  const next: Project = { ...project };
  delete next.beats;
  return next;
}

/**
 * 自动补拍本段（显式自动落拍）：按 clip 关键帧聚类算出局部候选拍点，换算成全局秒；
 * 只返回拍点表里还没有的缺口（距已有拍点 ≤ AUTO_BEAT_COVER_SEC 视为已有，不重复补），不删除 / 不改动已有拍点。
 */
export function autoFillBeatTimesForClip(
  project: Project,
  clip: ClipCore,
  clipIndex: number,
  clipStart: number,
): number[] {
  if (!Number.isFinite(clipStart) || clipStart < 0) {
    throw new ProjectEditError(`片段起点必须是非负有限数（收到 ${String(clipStart)}）`);
  }
  const index = Number.isFinite(clipIndex) ? Math.max(0, Math.floor(clipIndex)) : 0;
  const local = autoClipBeats(clip, index);
  if (local.length === 0) return [];
  const existing = project.beats?.beats ?? [];
  const start = beatRound(clipStart);
  const added: number[] = [];
  for (const t of local) {
    const at = beatRound(start + t);
    if (!Number.isFinite(at) || at < 0) continue;
    if (existing.some((beat) => Math.abs(beat.at - at) <= AUTO_BEAT_COVER_SEC + 1e-9)) continue;
    if (added.some((other) => Math.abs(other - at) <= AUTO_BEAT_COVER_SEC + 1e-9)) continue;
    added.push(at);
  }
  return added.sort((a, b) => a - b);
}

/** 把本段自动落拍补进拍点表（只补缺口，保留全部已有拍点 / 循环标记 / BPM）；没有可补的返回原 project。 */
export function patchProjectAutoFillClipBeats(
  project: Project,
  clip: ClipCore,
  clipIndex: number,
  clipStart: number,
): Project {
  const added = autoFillBeatTimesForClip(project, clip, clipIndex, clipStart);
  if (added.length === 0) return project;
  const current = baseMap(project);
  const beats: BeatMarker[] = [...current.beats, ...added.map((at) => ({ at }))];
  return withBeats(project, { ...current, beats });
}

/** 整体写入拍点表（CLIPLAB / 测试用）：校验后排序去重。 */
export function patchProjectBeatMap(project: Project, input: BeatMap): Project {
  if (input === null || typeof input !== 'object' || !Array.isArray(input.beats)) {
    throw new ProjectEditError('拍点表格式应为 { bpm?: number, beats: [{ at, intent?, note? }] }');
  }
  const bpm = input.bpm === undefined ? undefined : checkedBpm(input.bpm);
  const beats: BeatMarker[] = [];
  for (const beat of input.beats) {
    if (beat === null || typeof beat !== 'object' || typeof beat.at !== 'number' || !Number.isFinite(beat.at) || beat.at < 0) {
      throw new ProjectEditError('每个拍点都需要非负有限时刻 at');
    }
    if (beat.intent !== undefined && !['gap', 'conclusion', 'contrast'].includes(beat.intent)) {
      throw new ProjectEditError(`未知拍点意图 ${String(beat.intent)}`);
    }
    if (beat.loop !== undefined && typeof beat.loop !== 'boolean') {
      throw new ProjectEditError('拍点 loop 必须是布尔值');
    }
    const next: BeatMarker = { at: beatRound(beat.at) };
    if (beat.intent !== undefined) next.intent = beat.intent;
    if (beat.note !== undefined) {
      if (typeof beat.note !== 'string') throw new ProjectEditError('拍点 note 必须是字符串');
      next.note = beat.note;
    }
    if (beat.loop === true) next.loop = true;
    beats.push(next);
  }
  const map: BeatMap = bpm === undefined ? { beats } : { bpm, beats };
  return withBeats(project, map);
}

export { DEFAULT_BEAT_BPM };