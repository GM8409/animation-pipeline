// CLIPLAB 的只读快照（不碰 DOM、不写盘）：全部从当前 ClipCore / Project / Prototypes 现算。
// 坐标 / 时间口径与契约一致：placement 世界像素、实例关键帧局部秒、镜头帧 clip 绝对秒。
import type { ClipCore, ClipInstance } from '../../../contract/schema/clip-core.ts';
import { intrinsicDataOf } from '../../../contract/schema/instance-kind.ts';
import type { Project } from '../../../contract/schema/project.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { coreKeyTimes } from '../../../contract/core-motion.ts';
import { evaluateClipCore } from '../../../runtime/core-eval.ts';
import { cameraActive, cameraAt, cameraBasePose, cameraHasKeys, cameraPoseAt } from '../../../runtime/camera.ts';
import { layoutCoreText } from '../../../runtime/text-box.ts';
import { isSubtitleText, subtitleRectInOutput } from '../../../runtime/subtitle.ts';
import { cardBoxOf } from '../../../runtime/core-card.ts';
import { measureFig } from '../../../runtime/interpreters/fig.ts';
import type { ClipLabFrame, ClipLabFrameInstance, ClipLabInstanceSnapshot, ClipLabMaterial, ClipLabTimeline } from '../clip-lab.ts';
import { trackChannelsOf } from '../clip-lab.ts';
import { centerOf, cloneJson, emptyMaterialReason, materialIssueOf } from '../clip-ops.ts';
import { resolveLanes } from '../clip-lanes.ts';
import { worldBoxOf } from '../clip-scale.ts';
import type { WorldBox } from '../clip-scale.ts';

export function materialsSnapshot(prototypes: readonly Prototype[]): readonly ClipLabMaterial[] {
  return prototypes.map((proto) => {
    const emptyReason = emptyMaterialReason(proto);
    return {
      kind: proto.kind,
      engine: proto.engine,
      empty: emptyReason !== null,
      emptyReason,
      bones: proto.engine === 'fig' ? proto.bones.map((bone) => bone.id) : [],
    };
  });
}

export function instancesSnapshot(
  clip: ClipCore,
  prototypes: readonly Prototype[],
  selectedId: string | null,
): readonly ClipLabInstanceSnapshot[] {
  return clip.instances.map((instance, z) => {
    const proto = prototypes.find((item) => item.kind === instance.proto);
    const channels = trackChannelsOf(instance);
    return {
      ...cloneJson(instance),
      z,
      keyTimes: coreKeyTimes(instance),
      baseChannels: channels.baseChannels,
      boneChannels: channels.boneChannels,
      materialIssue: materialIssueOf(instance, proto),
      selected: instance.id === selectedId,
    };
  });
}

export function timelineSnapshot(
  clip: ClipCore,
  project: Project,
  t: number,
  selectedCameraKey: number | null,
): ClipLabTimeline {
  const layout = resolveLanes(clip);
  const zOf = new Map(clip.instances.map((instance, index) => [instance.id, index] as const));
  const lanes = layout.rows.map((row, rowIndex) => ({
    row: rowIndex,
    lane: row.lane,
    blocks: row.instances.map((instance) => {
      const channels = trackChannelsOf(instance);
      return {
        id: instance.id,
        z: zOf.get(instance.id) ?? -1,
        at: instance.existence.at,
        dur: instance.existence.dur,
        end: Math.round((instance.existence.at + instance.existence.dur) * 1e6) / 1e6,
        lane: instance.existence.lane ?? layout.laneOf.get(instance.id) ?? row.lane,
        row: rowIndex,
        keyTimes: coreKeyTimes(instance),
        baseChannels: channels.baseChannels,
        boneChannels: channels.boneChannels,
      };
    }),
  }));
  const keys = (clip.camera?.keys ?? []).map((key) => ({
    t: key.t,
    cx: key.cx,
    cy: key.cy,
    zoom: key.zoom,
    ease: key.ease ?? ('linear' as const),
  }));
  return {
    clipId: clip.id,
    duration: clip.duration,
    t,
    lanes,
    camera: {
      active: cameraActive(clip, project),
      hasKeys: cameraHasKeys(clip),
      base: cameraBasePose(clip, project),
      current: cameraPoseAt(clip, project, t),
      keys,
      selectedKey: selectedCameraKey,
    },
  };
}

function boxOfInstance(
  instance: ClipInstance,
  stateBase: ClipLabFrameInstance['base'],
  proto: Prototype | undefined,
  project: Project,
): WorldBox | null {
  const intrinsic = intrinsicDataOf(instance);
  if (intrinsic?.kind === 'card') return worldBoxOf(cardBoxOf(intrinsic.data), stateBase, { x: 0, y: 0 });
  if (intrinsic?.kind === 'text') {
    const box = layoutCoreText(intrinsic.data).box;
    // 字幕是输出画幅屏幕层：worldBox 直接报输出画幅里的安全区矩形（不吃 placement / 镜头）。
    if (isSubtitleText(intrinsic.data)) return subtitleRectInOutput(box.w, box.h, project.output.w, project.output.h);
    return worldBoxOf(box, stateBase, { x: 0, y: 0 });
  }
  if (proto === undefined || proto.engine !== 'fig') return null;
  return worldBoxOf(measureFig(proto, {}), stateBase, centerOf(proto));
}

export function frameSnapshot(
  clip: ClipCore,
  project: Project,
  prototypes: readonly Prototype[],
  rawT: number,
): ClipLabFrame {
  if (!Number.isFinite(rawT)) return { ok: false, error: `frame 时刻必须是有限数（收到 ${rawT}）` };
  const t = Math.min(Math.max(rawT, 0), clip.duration);
  const zOf = new Map(clip.instances.map((instance, index) => [instance.id, index] as const));
  const states = evaluateClipCore(clip, t);
  const instances: ClipLabFrameInstance[] = [];
  for (const state of states) {
    const instance = clip.instances.find((item) => item.id === state.id);
    if (instance === undefined) continue;
    const proto = prototypes.find((item) => item.kind === instance.proto);
    instances.push({
      id: state.id,
      proto: state.proto,
      z: zOf.get(state.id) ?? -1,
      base: state.base,
      pose: state.pose,
      alpha: state.alpha,
      worldBox: boxOfInstance(instance, state.base, proto, project),
      materialIssue: materialIssueOf(instance, proto),
    });
  }
  return {
    ok: true,
    clipId: clip.id,
    t,
    camera: cameraAt(clip, project, t),
    instances,
  };
}