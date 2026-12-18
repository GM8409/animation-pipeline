// 剪辑区镜头的界面侧纯逻辑：把 runtime/camera 的求值与 core-edit 的编辑串起来，
// 并给画布 / 面板提供统一的「固定视角」「聚焦到块」「未落镜头帧」口径。
import type { ClipCore, ClipInstance } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { evaluateCoreInstance } from '../../runtime/core-eval.ts';
import {
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  cameraAt,
  cameraHasKeys,
  cameraKeyAt,
  cameraPoseAt,
  clampCameraZoom,
} from '../../runtime/camera.ts';
import type { CameraPose, CameraView } from '../../runtime/camera.ts';
import { layoutCoreText } from '../../runtime/text-box.ts';
import { cardBoxOf } from '../../runtime/core-card.ts';
import { measureFig } from '../../runtime/interpreters/fig.ts';
import { CoreEditError, setCoreCameraStatic, writeCoreCameraKey } from '../app/core-edit.ts';
import { centerOf, roundT } from './clip-ops.ts';
import { clamp, worldBoxOf } from './clip-scale.ts';
import type { View, WorldBox } from './clip-scale.ts';

/** 未落盘的镜头预览（只在当前播放头时刻有效）：镜头有关键帧但这一刻还没打帧时，改机位只记在这里。 */
export interface CameraPending {
  readonly t: number;
  readonly cx: number;
  readonly cy: number;
  readonly zoom: number;
}

export interface CameraFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const T_EPS = 1e-6;

export function cameraPendingAt(pending: CameraPending | null, t: number): CameraPending | null {
  if (pending === null) return null;
  return Math.abs(pending.t - t) <= T_EPS ? pending : null;
}

/** 镜头这一刻是否已经有一颗关键帧（决定改机位是改帧、改静态，还是只留未落帧预览）。 */
export function cameraHasKeyAt(clip: ClipCore, t: number): boolean {
  return cameraKeyAt(clip, t) !== undefined;
}

/** 这一刻显示用的镜头机位：未落帧预览优先，其次按轨道求值。 */
export function cameraPoseForDisplay(
  clip: ClipCore,
  project: Project,
  t: number,
  pending: CameraPending | null,
): { readonly pose: CameraPose; readonly pending: boolean } {
  const here = cameraPendingAt(pending, t);
  if (here !== null) return { pose: { cx: here.cx, cy: here.cy, zoom: here.zoom }, pending: true };
  return { pose: cameraPoseAt(clip, project, t), pending: false };
}

/** 把镜头取景矩形钉在画布中央（四周留 ratio 的边距），返回「世界 → 屏幕」视图与固定的屏幕取景框。 */
export function fixedCameraView(
  camera: CameraView,
  stageW: number,
  stageH: number,
  ratio = 0.86,
): { readonly view: View; readonly frame: CameraFrame } {
  if (!(stageW > 0) || !(stageH > 0) || !(camera.w > 0) || !(camera.h > 0)) {
    return { view: { scale: 1, ox: 0, oy: 0 }, frame: { x: 0, y: 0, w: 0, h: 0 } };
  }
  const aspect = camera.w / camera.h;
  let fw = stageW * ratio;
  let fh = fw / aspect;
  if (fh > stageH * ratio) {
    fh = stageH * ratio;
    fw = fh * aspect;
  }
  const x = (stageW - fw) / 2;
  const y = (stageH - fh) / 2;
  const scale = fw / camera.w;
  return {
    view: { scale, ox: x - camera.x * scale, oy: y - camera.y * scale },
    frame: { x, y, w: fw, h: fh },
  };
}

/** 世界中的镜头矩形换成普通编辑视图下的屏幕矩形（画虚线框用）。 */
export function cameraScreenRect(camera: CameraView, view: View): CameraFrame {
  return {
    x: view.ox + camera.x * view.scale,
    y: view.oy + camera.y * view.scale,
    w: camera.w * view.scale,
    h: camera.h * view.scale,
  };
}

export function clampCameraPose(pose: CameraPose): CameraPose {
  return { cx: pose.cx, cy: pose.cy, zoom: clampCameraZoom(pose.zoom) };
}

/**
 * 把一次机位改动落到 clip 上（调用方保证此时不是「有关键帧但这一刻没帧」的未落帧场景）：
 *   - 还没有任何镜头关键帧 → 改静态机位；
 *   - 已有关键帧 → 写/改当前时刻的镜头帧。
 */
export function applyCameraPose(clip: ClipCore, t: number, pose: CameraPose): ClipCore {
  const next = clampCameraPose(pose);
  if (!cameraHasKeys(clip)) return setCoreCameraStatic(clip, next);
  return writeCoreCameraKey(clip, t, next);
}

/** 打镜头帧：把当前有效机位（未落帧预览优先）记到 clip 时刻 t。 */
export function pinCameraKey(
  clip: ClipCore,
  project: Project,
  t: number,
  pending: CameraPending | null,
): ClipCore {
  const here = cameraPendingAt(pending, t);
  const pose: CameraPose = here !== null ? { cx: here.cx, cy: here.cy, zoom: here.zoom } : cameraPoseAt(clip, project, t);
  return writeCoreCameraKey(clip, roundT(clamp(t, 0, clip.duration)), clampCameraPose(pose));
}

/** 世界包围盒 + 画幅 → 聚焦机位（目标占画幅约 68%，夹在镜头缩放范围内）。 */
export function cameraPoseForBox(project: Project, box: WorldBox): CameraPose {
  const w = Math.max(box.w, 1e-3);
  const h = Math.max(box.h, 1e-3);
  const raw = Math.min((project.output.w * 0.68) / w, (project.output.h * 0.68) / h);
  const zoom = clamp(raw, Math.max(CAMERA_MIN_ZOOM, 0.05), Math.min(CAMERA_MAX_ZOOM, 20));
  return { cx: box.x + box.w / 2, cy: box.y + box.h / 2, zoom };
}

/** 聚一个实例：求它在 clip 时刻 t 的世界包围盒，再换算成镜头机位；不在场时抛 CoreEditError。 */
export function cameraPoseForInstance(
  clip: ClipCore,
  project: Project,
  prototypes: readonly Prototype[],
  instanceId: string,
  t: number,
): CameraPose {
  const instance: ClipInstance | undefined = clip.instances.find((item) => item.id === instanceId);
  if (instance === undefined) throw new CoreEditError(`clip "${clip.id}" 里没有实例 "${instanceId}"`);
  const state = evaluateCoreInstance(instance, t);
  if (state === null) {
    throw new CoreEditError(`实例 "${instanceId}" 在 ${t.toFixed(2)}s 不在场，镜头没法聚焦它`);
  }
  let box: WorldBox;
  if (instance.card !== undefined) {
    box = worldBoxOf(cardBoxOf(instance.card), state.base, { x: 0, y: 0 });
  } else if (instance.text !== undefined) {
    box = worldBoxOf(layoutCoreText(instance.text).box, state.base, { x: 0, y: 0 });
  } else {
    const proto = prototypes.find((item) => item.kind === instance.proto);
    if (proto === undefined || proto.engine !== 'fig') {
      throw new CoreEditError(`实例 "${instanceId}" 的原型 "${instance.proto}" 不是可量尺寸的绘图原型`);
    }
    box = worldBoxOf(measureFig(proto, {}), state.base, centerOf(proto));
  }
  return cameraPoseForBox(project, box);
}

/** 在 clip 时刻 t 给某个实例打一颗聚焦镜头帧（显式动作：按钮 / 快捷键触发）。 */
export function focusCameraOnInstance(
  clip: ClipCore,
  project: Project,
  prototypes: readonly Prototype[],
  instanceId: string,
  t: number,
): { readonly clip: ClipCore; readonly keyT: number; readonly pose: CameraPose } {
  const keyT = roundT(clamp(t, 0, clip.duration));
  const pose = cameraPoseForInstance(clip, project, prototypes, instanceId, keyT);
  return { clip: writeCoreCameraKey(clip, keyT, pose), keyT, pose };
}

/** 镜头对这一刻画面的取景（带 override 预览），画布画框 / 裁切用。 */
export function cameraViewForDisplay(
  clip: ClipCore,
  project: Project,
  t: number,
  pending: CameraPending | null,
): CameraView {
  const pose = cameraPoseForDisplay(clip, project, t, pending).pose;
  return cameraAt(clip, project, t, pose);
}