// 片段「入口转场」的纯编辑操作（挂在后一段 clip.transitionIn 上，跟 clip 文件走）。
import type { ClipCore, CoreTransition } from '../../contract/schema/clip-core.ts';
import { CoreEditError } from '../app/core-edit.ts';

export const TRANSITION_LABEL: Record<CoreTransition['kind'], string> = {
  crossfade: '交叉叠化（crossfade）',
  dip: '压暗过场（dip）',
  morph: '平滑过渡（morph）',
  reveal: '圆形揭示（reveal）',
};

const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;

/** 改这一段的入口转场；`null` = 去掉（从上一段硬切进来）。 */
export function patchClipTransition(clip: ClipCore, next: CoreTransition | null): ClipCore {
  if (next === null) {
    const { transitionIn: _drop, ...rest } = clip;
    return rest;
  }
  if (!Number.isFinite(next.dur)) throw new CoreEditError(`转场时长必须是有限数（${next.dur}）`);
  const dur = round4(next.dur);
  if (!(dur > 0)) throw new CoreEditError(`转场时长必须大于 0（${dur}）`);
  if (dur > clip.duration + 1e-9) {
    throw new CoreEditError(`入口转场 ${dur}s 超过了片段时长 ${clip.duration}s`);
  }
  return { ...clip, transitionIn: { kind: next.kind, dur } };
}

/** 改这一段的背景色覆盖；`null` = 清掉覆盖，回落到工程背景。 */
export function patchClipBackground(clip: ClipCore, next: string | null): ClipCore {
  if (next === null) {
    const { background: _drop, ...rest } = clip;
    return rest;
  }
  const color = next.trim();
  if (color.length === 0) throw new CoreEditError('片段背景色不能为空');
  return { ...clip, background: color };
}