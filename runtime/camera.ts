// 片段级镜头的纯求值：给定 ClipCore + project.output + clip 内时刻 t，
// 算出这一刻镜头在世界坐标里的取景矩形（x/y 左上角、w/h 宽高）。
//
// 口径：
//   - zoom = 1 时取景矩形正好是整个输出画幅；zoom = 2 时看到画幅的一半宽高；
//   - (cx, cy) 是取景矩形中心（世界坐标，原点 = 画幅左上角）；
//   - 有 keys 时按关键帧逐通道插值（起点帧的 ease 管到下一帧；hold = 定格；首帧之前 / 末帧之后保持端点）；
//   - 没有 camera 或没有 keys 时停在静态机位（缺省 = 画幅中心 + zoom 1）。
import type { ClipCore, CoreCameraKey, CoreEase } from '../contract/schema/clip-core.ts';
import type { Project } from '../contract/schema/project.ts';
import { clamp01, eased, lerp } from './time.ts';

export const CAMERA_MIN_ZOOM = 0.05;
export const CAMERA_MAX_ZOOM = 40;

/** 镜头求值只依赖输出宽高（Project 天然满足；纯函数测试可只传 { output }）。 */
export type CameraOutput = Pick<Project, 'output'>;

/** 没有工程上下文时的兜底输出画幅（单测 / runtime 直接调用用）。 */
export const DEFAULT_CAMERA_OUTPUT: CameraOutput = { output: { w: 1920, h: 1080 } };

export interface CameraPose {
  readonly cx: number;
  readonly cy: number;
  readonly zoom: number;
}

/** 镜头在世界坐标里的取景矩形。 */
export interface CameraView extends CameraPose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const clampCameraZoom = (zoom: number): number =>
  Math.min(CAMERA_MAX_ZOOM, Math.max(CAMERA_MIN_ZOOM, zoom));

/** 没有显式 camera 时：整段看完整画幅。 */
export function defaultCameraPose(project: CameraOutput): CameraPose {
  return { cx: project.output.w / 2, cy: project.output.h / 2, zoom: 1 };
}

/** 完整输出画幅的取景矩形（等价默认机位；没有 camera 时用它兜底）。 */
export function fullFrameCamera(project: CameraOutput): CameraView {
  const { w, h } = project.output;
  return { cx: w / 2, cy: h / 2, zoom: 1, x: 0, y: 0, w, h };
}

/** 两套镜头取景之间按进度插值（morph / reveal 转场用）；缺一边时取另一边。 */
export function lerpCameraView(
  from: CameraView | undefined,
  to: CameraView | undefined,
  p: number,
  fallback: CameraOutput,
): CameraView {
  const a = from ?? fullFrameCamera(fallback);
  const b = to ?? fullFrameCamera(fallback);
  if (p <= 0) return a;
  if (p >= 1) return b;
  const outW = a.w * a.zoom;
  const outH = a.h * a.zoom;
  const k = Math.min(Math.max(p, 0), 1);
  const zoom = a.zoom + (b.zoom - a.zoom) * k;
  const cx = a.cx + (b.cx - a.cx) * k;
  const cy = a.cy + (b.cy - a.cy) * k;
  const w = outW / zoom;
  const h = outH / zoom;
  return { cx, cy, zoom, x: cx - w / 2, y: cy - h / 2, w, h };
}

/** 静态机位（不读关键帧）。 */
export function cameraBasePose(clip: ClipCore, project: CameraOutput): CameraPose {
  const camera = clip.camera;
  if (camera === undefined) return defaultCameraPose(project);
  return { cx: camera.cx, cy: camera.cy, zoom: camera.zoom };
}

export function cameraKeyTimes(clip: ClipCore): number[] {
  const keys = clip.camera?.keys;
  if (keys === undefined || keys.length === 0) return [];
  return keys.map((key) => key.t);
}

export function cameraHasKeys(clip: ClipCore): boolean {
  return (clip.camera?.keys?.length ?? 0) > 0;
}

export function cameraKeyAt(clip: ClipCore, t: number): CoreCameraKey | undefined {
  const keys = clip.camera?.keys;
  if (keys === undefined) return undefined;
  return keys.find((key) => Math.abs(key.t - t) <= 1e-6);
}

const samplePose = (keys: readonly CoreCameraKey[], fallback: CameraPose, t: number): CameraPose => {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (first === undefined || last === undefined) return fallback;
  if (t <= first.t) return { cx: first.cx, cy: first.cy, zoom: first.zoom };
  if (t >= last.t) return { cx: last.cx, cy: last.cy, zoom: last.zoom };
  for (let i = 0; i < keys.length - 1; i += 1) {
    const from = keys[i];
    const to = keys[i + 1];
    if (from === undefined || to === undefined) continue;
    if (t < from.t || t >= to.t) continue;
    const ease: CoreEase | undefined = from.ease;
    if (ease === 'hold') return { cx: from.cx, cy: from.cy, zoom: from.zoom };
    const p = clamp01((t - from.t) / (to.t - from.t));
    const k = eased(ease === 'inOut' ? 'inOut' : 'linear', p);
    return {
      cx: lerp(from.cx, to.cx, k),
      cy: lerp(from.cy, to.cy, k),
      zoom: lerp(from.zoom, to.zoom, k),
    };
  }
  return { cx: last.cx, cy: last.cy, zoom: last.zoom };
};

/** 这一刻的有效机位；override 用于「未落镜头帧」的预览。 */
export function cameraPoseAt(clip: ClipCore, project: CameraOutput, t: number, override?: CameraPose | null): CameraPose {
  if (override !== undefined && override !== null) {
    return { cx: override.cx, cy: override.cy, zoom: override.zoom };
  }
  const keys = clip.camera?.keys;
  const base = cameraBasePose(clip, project);
  if (keys === undefined || keys.length === 0) return base;
  return samplePose(keys, base, t);
}

/** 这一刻镜头的世界取景矩形。 */
export function cameraAt(clip: ClipCore, project: CameraOutput, t: number, override?: CameraPose | null): CameraView {
  const pose = cameraPoseAt(clip, project, t, override);
  const w = project.output.w / pose.zoom;
  const h = project.output.h / pose.zoom;
  return { ...pose, x: pose.cx - w / 2, y: pose.cy - h / 2, w, h };
}

/** 镜头是否已经离开「整段看完整画幅」的默认状态（决定画布上要不要画取景框，避免无谓视觉噪音）。 */
export function cameraActive(clip: ClipCore, project: CameraOutput): boolean {
  const camera = clip.camera;
  if (camera === undefined) return false;
  if (camera.keys !== undefined && camera.keys.length > 0) return true;
  const base = defaultCameraPose(project);
  return Math.abs(camera.cx - base.cx) > 1e-6 || Math.abs(camera.cy - base.cy) > 1e-6 || Math.abs(camera.zoom - base.zoom) > 1e-6;
}