// 成片帧的形状约定：film.ts / film-transition.ts / film-ppt.ts / host 播放器共用。
// 只放类型，避免转场求值与全片时间轴互相 import 成环。
import type { ClipCore, ClipInstance, CoreTransition } from '../contract/schema/clip-core.ts';
import type { CameraView } from './camera.ts';
import type { CoreInstanceState } from './core-eval.ts';

/** 成片某一帧里要画的一层：实例数据（可能已被 morph 插值）+ 该帧姿态读数。 */
export interface FilmLayer {
  readonly instance: ClipInstance;
  readonly state: CoreInstanceState;
  /** 该层使用的镜头取景；缺省回落到所在场景 / 帧的 camera（再缺省 = 完整输出画幅）。 */
  readonly camera?: CameraView;
}

/** 成片中一个片段的起止区间；顺序与 project.clips 一致。 */
export interface FilmEntry {
  readonly clip: ClipCore;
  readonly start: number;
  readonly end: number;
  /** 仅 index > 0 且该段写了入口转场时存在。 */
  readonly transitionIn?: CoreTransition;
}

export interface FilmTimeline {
  readonly entries: readonly FilmEntry[];
  readonly total: number;
}

/** 当前帧正处在哪个入口转场里（普通帧为 null）。 */
export interface FilmTransitionInfo {
  readonly kind: CoreTransition['kind'];
  readonly dur: number;
  /** 线性进度 0..1（localT / dur）。 */
  readonly progress: number;
  /** 套用 inOut 缓动后的实际插值进度。 */
  readonly eased: number;
  readonly fromClipId: string;
  readonly toClipId: string;
}

/** 画幅归一化圆形裁切：圆心 (ox, oy) ∈ [0,1]²，radius 以画幅对角线 hypot(w,h) 为单位（0..1）。 */
export interface FilmCircle {
  readonly ox: number;
  readonly oy: number;
  readonly radius: number;
}

/** 成片中的一个绘制场景：背景色覆盖（null = 回落工程背景）+ 层列表 + 可选圆形裁切 + 可选镜头。 */
export interface FilmScene {
  readonly background: string | null;
  readonly layers: readonly FilmLayer[];
  readonly circle?: FilmCircle;
  readonly camera?: CameraView;
}

export interface FilmFrame {
  readonly index: number;
  /** 当前所在片段（转场期间 = 进入段）。 */
  readonly clip: ClipCore;
  readonly clipId: string;
  /** 相对当前片段起点的局部秒数。 */
  readonly localT: number;
  /** 当前片段背景色覆盖；null = 回落工程背景。 */
  readonly background: string | null;
  /** 舞台层（不含字幕）；每层可带自己的镜头（转场时新旧两段各用各的镜头）。 */
  readonly layers: readonly FilmLayer[];
  /** 当前片段的镜头取景；缺省 = 完整输出画幅（无镜头数据时的兼容口径）。 */
  readonly camera?: CameraView;
  /** 字幕层：输出画幅屏幕空间，不跟镜头、不参与 morph 几何插值；缺省 = 没有字幕。 */
  readonly subtitles?: readonly FilmLayer[];
  /** 需要按场景分组绘制时存在（reveal：旧段全幅场景 + 新段圆内场景）。 */
  readonly scenes?: readonly FilmScene[];
  readonly transition: FilmTransitionInfo | null;
}