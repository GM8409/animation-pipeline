// 入口转场编辑：挂在后一段 clip.transitionIn 上，校验有限、>0、≤ duration。
import { describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/clip-core';
import { CoreEditError } from '../../host/app/core-edit';
import { TRANSITION_LABEL, patchClipBackground, patchClipTransition } from '../../host/clip/clip-transition';
import { emptyClip } from '../support/fixtures';

describe('patchClipTransition', () => {
  it('设置 / 覆盖转场，产物过 schema；去掉后字段消失', () => {
    const clip = emptyClip('intro', 4);
    const set = patchClipTransition(clip, { kind: 'crossfade', dur: 1.23456 });
    expect(set.transitionIn).toEqual({ kind: 'crossfade', dur: 1.2346 });
    expect(ClipCoreSchema.safeParse(set).success).toBe(true);
    const over = patchClipTransition(set, { kind: 'dip', dur: 2 });
    expect(over.transitionIn).toEqual({ kind: 'dip', dur: 2 });
    const cleared = patchClipTransition(over, null);
    expect(cleared.transitionIn).toBeUndefined();
    expect('transitionIn' in cleared).toBe(false);
    // 原 clip 不被暗改
    expect(clip.transitionIn).toBeUndefined();
  });

  it('非法时长抛 CoreEditError：非有限 / 非正 / 超过片段时长', () => {
    const clip = emptyClip('intro', 4);
    expect(() => patchClipTransition(clip, { kind: 'dip', dur: 0 })).toThrow(CoreEditError);
    expect(() => patchClipTransition(clip, { kind: 'dip', dur: -1 })).toThrow(/大于 0/);
    expect(() => patchClipTransition(clip, { kind: 'dip', dur: Number.NaN })).toThrow(/有限数/);
    expect(() => patchClipTransition(clip, { kind: 'dip', dur: 4.0001 })).toThrow(/超过了片段时长/);
    expect(patchClipTransition(clip, { kind: 'dip', dur: 4 }).transitionIn?.dur).toBe(4);
    expect(patchClipTransition(clip, { kind: 'morph', dur: 1 }).transitionIn).toEqual({ kind: 'morph', dur: 1 });
  });

  it('四种转场都有中文标签', () => {
    expect(TRANSITION_LABEL.crossfade).toContain('交叉叠化');
    expect(TRANSITION_LABEL.dip).toContain('压暗');
    expect(TRANSITION_LABEL.morph).toContain('平滑');
    expect(TRANSITION_LABEL.reveal).toContain('圆形揭示');
    expect(patchClipTransition(emptyClip('intro', 4), { kind: 'reveal', dur: 1 }).transitionIn).toEqual({
      kind: 'reveal',
      dur: 1,
    });
  });
});

describe('patchClipBackground', () => {
  it('设置 / 覆盖 / 清空片段背景色；空串抛 CoreEditError；原 clip 不被暗改', () => {
    const clip = emptyClip('intro', 4);
    const set = patchClipBackground(clip, ' #f4efe2 ');
    expect(set.background).toBe('#f4efe2');
    expect(ClipCoreSchema.safeParse(set).success).toBe(true);
    expect(clip.background).toBeUndefined();
    const cleared = patchClipBackground(set, null);
    expect(cleared.background).toBeUndefined();
    expect('background' in cleared).toBe(false);
    expect(ClipCoreSchema.safeParse(cleared).success).toBe(true);
    expect(() => patchClipBackground(clip, '   ')).toThrow(CoreEditError);
  });
});