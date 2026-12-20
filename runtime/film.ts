// 全片求值：把 `project.clips` 按顺序拼成成片时间轴，并在每段入口组合跨段转场帧。
//
// 时间口径（与 schema 的「入口转场挂在后一段」一致）：
//   - 成片总时长 = Σ clip.duration；转场不额外加时长，也不裁切片段。
//   - 后一段 `transitionIn.dur` 落在本段开头 `[start, start + dur)`：0s 取上一段末帧，
//     `dur` 秒处落到本段该时刻的真帧；段内之后照常显示本段。
//   - 第一段的 transitionIn 不生效（没有上一段）。
//
// 镜头与字幕口径：
//   - 舞台层按 clip.camera 的取景矩形投到输出画幅（没有 camera = 完整画幅）；
//   - 字幕是独立屏幕层（frame.subtitles），永远贴输出画幅底部安全区，不吃镜头；
//   - 转场期间旧段舞台层带旧镜头、新段带新镜头，字幕在屏幕层按进度叠化。
//
// 转场合成细节（morph / reveal / crossfade / dip）住在 film-transition.ts；
// 这里只负责「时间轴 → 两帧」的挑选，以及给 PPT 播放器暴露任意两帧转场入口。
import type { ClipCore, CoreTransition } from '../contract/schema/clip-core.ts';
import { cameraAt, DEFAULT_CAMERA_OUTPUT } from './camera.ts';
import type { CameraOutput } from './camera.ts';
import { evaluateClipCore } from './core-eval.ts';
import { mixFilmContent } from './film-transition.ts';
import type { FilmEntry, FilmFrame, FilmLayer, FilmTimeline } from './film-types.ts';
import { isSubtitleInstance } from './subtitle.ts';
import { clamp01, eased } from './time.ts';

export type {
  FilmCircle,
  FilmEntry,
  FilmFrame,
  FilmLayer,
  FilmScene,
  FilmTimeline,
  FilmTransitionInfo,
} from './film-types.ts';

const EPS = 1e-9;

/** 按 project.clips 的顺序拼出全片时间轴（总时长 = 各段时长之和）。 */
export function buildFilmTimeline(clips: readonly ClipCore[]): FilmTimeline {
  const entries: FilmEntry[] = [];
  let cursor = 0;
  clips.forEach((clip, index) => {
    const start = cursor;
    const end = start + clip.duration;
    entries.push({
      clip,
      start,
      end,
      ...(index > 0 && clip.transitionIn !== undefined ? { transitionIn: clip.transitionIn } : {}),
    });
    cursor = end;
  });
  return { entries, total: cursor };
}

const layersOf = (clip: ClipCore, localT: number): { readonly layers: FilmLayer[]; readonly subtitles: FilmLayer[] } => {
  const layers: FilmLayer[] = [];
  const subtitles: FilmLayer[] = [];
  for (const state of evaluateClipCore(clip, localT)) {
    const instance = clip.instances.find((item) => item.id === state.id);
    if (instance === undefined) continue;
    if (isSubtitleInstance(instance)) subtitles.push({ instance, state });
    else layers.push({ instance, state });
  }
  return { layers, subtitles };
};

/** 单个片段在局部时刻的帧（PPT 静止页 / 页内拍点 / 缩略图用；不掺上一段转场）。 */
export function clipFrameAt(
  clip: ClipCore,
  localT: number,
  index = 0,
  project: CameraOutput = DEFAULT_CAMERA_OUTPUT,
): FilmFrame {
  const t = Math.min(Math.max(localT, 0), clip.duration);
  const { layers, subtitles } = layersOf(clip, t);
  return {
    index,
    clip,
    clipId: clip.id,
    localT: t,
    background: clip.background ?? null,
    camera: cameraAt(clip, project, t),
    layers,
    ...(subtitles.length > 0 ? { subtitles } : {}),
    transition: null,
  };
}

/** 任意两帧之间按 transition 合成（PPT 页间转场从当前显示帧出发，不必是上一页末帧）。 */
export function transitionBetweenFrames(
  from: FilmFrame,
  to: FilmFrame,
  transition: CoreTransition,
  progress: number,
): FilmFrame {
  const p = clamp01(progress);
  const easedP = eased('inOut', p);
  const mixed = mixFilmContent(from, to, transition.kind, easedP);
  const camera = mixed.camera ?? to.camera ?? from.camera;
  return {
    index: to.index,
    clip: to.clip,
    clipId: to.clipId,
    localT: to.localT,
    background: to.background,
    ...(camera === undefined ? {} : { camera }),
    layers: mixed.layers,
    ...(mixed.subtitles !== undefined ? { subtitles: mixed.subtitles } : {}),
    ...(mixed.scenes !== undefined ? { scenes: mixed.scenes } : {}),
    transition: {
      kind: transition.kind,
      dur: transition.dur,
      progress: p,
      eased: easedP,
      fromClipId: from.clipId,
      toClipId: to.clipId,
    },
  };
}

/** 单帧求值：按全片时刻 globalT 找到所属片段，必要时与上一段组合转场。 */
export function filmFrameAt(
  clips: readonly ClipCore[],
  globalT: number,
  project: CameraOutput = DEFAULT_CAMERA_OUTPUT,
): FilmFrame | null {
  const timeline = buildFilmTimeline(clips);
  const { entries } = timeline;
  if (entries.length === 0) return null;
  const t = Math.min(Math.max(globalT, 0), timeline.total);
  let index = entries.findIndex((entry) => t < entry.end - EPS);
  if (index < 0) index = entries.length - 1;
  const entry = entries[index] as FilmEntry;
  const localT = Math.min(Math.max(t - entry.start, 0), entry.clip.duration);
  const next = entry.clip;
  const prevEntry = index > 0 ? entries[index - 1] : undefined;
  const transitionIn = entry.transitionIn;
  if (prevEntry === undefined || transitionIn === undefined || localT >= transitionIn.dur - EPS) {
    return clipFrameAt(next, localT, index, project);
  }
  const prev = prevEntry.clip;
  const from = clipFrameAt(prev, prev.duration, index - 1, project);
  const to = clipFrameAt(next, localT, index, project);
  return transitionBetweenFrames(from, to, transitionIn, localT / transitionIn.dur);
}