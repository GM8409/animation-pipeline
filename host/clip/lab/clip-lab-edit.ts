// CLIPLAB 专用的纯编辑组合（不碰 DOM / 写盘）：复用 core-edit / clip-ops / clip-lanes，
// 把「加实例 + 可选 dur/placement」「移动存在块（自动延后片段时长 + 换轨）」这类复合动作收在一处，
// 让 useClipLab 只负责会话胶水、让单测能直接钉住结果。
import type { ClipCore, CoreCard, CoreText, CoreTransform } from '../../../contract/schema/clip-core.ts';
import type { Project } from '../../../contract/schema/project.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { CoreEditError, MIN_DUR, patchCoreCard, patchCoreExistence, patchCorePlacement, patchCoreText } from '../../app/core-edit.ts';
import { addCardInstance, addInstanceOf, addTextInstance } from '../clip-ops.ts';
import { assignLane, ensureExplicitLanes } from '../clip-lanes.ts';

const r4 = (value: number): number => Math.round(value * 1e4) / 1e4;

const finite = (value: number, name: string): number => {
  if (!Number.isFinite(value)) throw new CoreEditError(`${name} 必须是有限数（${value}）`);
  return value;
};

const checkedStart = (clip: ClipCore, at: number): number => {
  const value = finite(at, '存在起点');
  if (value < 0 || value > clip.duration + 1e-9) {
    throw new CoreEditError(`存在起点 ${value}s 不在片段 [0, ${clip.duration}] 内（要追加到片尾用 at=${clip.duration}）`);
  }
  return Math.min(Math.max(value, 0), clip.duration);
};

const TRANSFORM_KEYS = ['x', 'y', 'rot', 'scale'] as const;

function checkedPlacement(patch: Partial<CoreTransform> | undefined): Partial<CoreTransform> | null {
  if (patch === undefined) return null;
  for (const key of Object.keys(patch)) {
    if (!(TRANSFORM_KEYS as readonly string[]).includes(key)) {
      throw new CoreEditError(`未知的 placement 字段「${key}」：只支持 x / y / rot / scale`);
    }
  }
  return Object.keys(patch).length === 0 ? null : patch;
}

export interface LabAddInstanceExtra {
  readonly dur?: number;
  readonly placement?: Partial<CoreTransform>;
}

export interface LabAddTextExtra extends LabAddInstanceExtra {
  readonly text?: Partial<CoreText>;
}

export interface LabAddCardExtra extends LabAddInstanceExtra {
  readonly card?: Partial<CoreCard>;
}

/** addInstance* 共用的尾部改动：可选存在时长 + 可选 placement；时长超过片尾自动延后 clip.duration。 */
function applyAddExtra(clip: ClipCore, id: string, extra: LabAddInstanceExtra): ClipCore {
  let next = clip;
  const instance = next.instances.find((item) => item.id === id);
  if (instance === undefined) throw new CoreEditError(`刚加入的实例 "${id}" 不见了`);
  if (extra.dur !== undefined) {
    const dur = r4(finite(extra.dur, '存在时长'));
    if (!(dur > 0) || dur < MIN_DUR - 1e-9) {
      throw new CoreEditError(`存在时长 ${extra.dur}s 太短：最短 ${MIN_DUR}s`);
    }
    const end = r4(instance.existence.at + dur);
    const widened = end > next.duration + 1e-9 ? { ...next, duration: Math.max(next.duration, end) } : next;
    next = patchCoreExistence(widened, id, { dur });
  }
  const placement = checkedPlacement(extra.placement);
  if (placement !== null) next = patchCorePlacement(next, id, placement);
  return next;
}

/** 加入一个原型素材实例：默认从 at 开始 2s、居中、落在最前层；可选覆盖时长与出生布局。 */
export function addLabInstance(
  clip: ClipCore,
  proto: Prototype,
  project: Project,
  at: number,
  extra: LabAddInstanceExtra = {},
): { clip: ClipCore; id: string } {
  const start = checkedStart(clip, at);
  const added = addInstanceOf(clip, proto, project, start);
  const instance = added.instances[added.instances.length - 1];
  if (instance === undefined) throw new CoreEditError('加入实例失败：结果里没有新实例');
  return { clip: applyAddExtra(added, instance.id, extra), id: instance.id };
}

/** 加入一个固有文字框；可选覆盖文字属性 / 存在时长 / 出生布局。 */
export function addLabText(
  clip: ClipCore,
  project: Project,
  at: number,
  extra: LabAddTextExtra = {},
): { clip: ClipCore; id: string } {
  const start = checkedStart(clip, at);
  const added = addTextInstance(clip, project, start);
  const instance = added.instances[added.instances.length - 1];
  if (instance === undefined) throw new CoreEditError('加入文字框失败：结果里没有新实例');
  let next = applyAddExtra(added, instance.id, extra);
  if (extra.text !== undefined && Object.keys(extra.text).length > 0) next = patchCoreText(next, instance.id, extra.text);
  return { clip: next, id: instance.id };
}

/** 加入一个固有卡片；可选覆盖卡片属性 / 存在时长 / 出生布局。 */
export function addLabCard(
  clip: ClipCore,
  project: Project,
  at: number,
  extra: LabAddCardExtra = {},
): { clip: ClipCore; id: string } {
  const start = checkedStart(clip, at);
  const added = addCardInstance(clip, project, start);
  const instance = added.instances[added.instances.length - 1];
  if (instance === undefined) throw new CoreEditError('加入卡片失败：结果里没有新实例');
  let next = applyAddExtra(added, instance.id, extra);
  if (extra.card !== undefined && Object.keys(extra.card).length > 0) next = patchCoreCard(next, instance.id, extra.card);
  return { clip: next, id: instance.id };
}

export interface LabBlockMove {
  readonly at?: number;
  readonly dur?: number;
  readonly row?: number;
}

/**
 * 按时间轴上「挪块」的口径改一个存在块：
 *   - at / dur 给绝对秒；超出片尾自动把 clip.duration 撑长；同轨重叠仍由 patchCoreExistence 拒绝；
 *   - row 是从上往下数的轨道下标（0 = 最上面），同某条轨冲突由 assignLane 拒绝；
 *   - 会先把轨道写实成显式 lane（与时间轴拖拽一致）。
 */
export function moveLabBlock(clip: ClipCore, id: string, patch: LabBlockMove): ClipCore {
  const hasAt = patch.at !== undefined;
  const hasDur = patch.dur !== undefined;
  const hasRow = patch.row !== undefined;
  if (!hasAt && !hasDur && !hasRow) {
    throw new CoreEditError('moveBlock 没有给出要移动的字段（at / dur / row 至少给一个）');
  }
  let next = ensureExplicitLanes(clip);
  const instance = next.instances.find((item) => item.id === id);
  if (instance === undefined) throw new CoreEditError(`clip "${clip.id}" 里没有实例 "${id}"`);
  if (hasAt || hasDur) {
    const at = hasAt ? r4(finite(patch.at as number, '存在起点')) : instance.existence.at;
    const dur = hasDur ? r4(finite(patch.dur as number, '存在时长')) : instance.existence.dur;
    if (at < 0) throw new CoreEditError(`存在起点不能为负（${at}）`);
    if (!(dur > 0) || dur < MIN_DUR - 1e-9) {
      throw new CoreEditError(`存在时长 ${dur}s 太短：最短 ${MIN_DUR}s`);
    }
    const end = r4(at + dur);
    const widened = end > next.duration + 1e-9 ? { ...next, duration: Math.max(next.duration, end) } : next;
    next = patchCoreExistence(widened, id, { at, dur });
  }
  if (hasRow) {
    const row = finite(patch.row as number, '目标轨道下标');
    next = assignLane(next, id, Math.trunc(row));
  }
  return next;
}