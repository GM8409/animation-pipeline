// 段尾淡出：`cut` 恒 1、`fade` 在最后 dur 秒线性降到 0，且只乘在像素上。
//
// 为什么值得单测：这是"数据里写了、之前没人读"的那种字段——写错不报错，画面上只是"没淡"。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { validate } from '../../contract/validate';
import { seamFadeOf } from '../../runtime/seam';

const clipOf = (duration: number, exit: unknown): Clip => {
  const raw = {
    id: 'c1',
    duration,
    entry: [],
    exit,
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors: [],
  };
  const result = validate(ClipSchema, raw, 'clips/c1.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

describe('seamFadeOf · cut', () => {
  it('硬切：从段首到段尾都是 1', () => {
    const clip = clipOf(3, { kind: 'cut' });
    expect(seamFadeOf(clip, 0)).toBe(1);
    expect(seamFadeOf(clip, 2.999)).toBe(1);
    expect(seamFadeOf(clip, 3)).toBe(1);
  });
});

describe('seamFadeOf · fade', () => {
  const clip = clipOf(3, { kind: 'fade', dur: 0.3 });

  it('淡出开始之前是 1（不被提前压暗）', () => {
    expect(seamFadeOf(clip, 0)).toBe(1);
    expect(seamFadeOf(clip, 2.7)).toBe(1);
  });

  it('中途是一半', () => {
    expect(seamFadeOf(clip, 2.85)).toBeCloseTo(0.5, 6);
  });

  it('到段尾是 0，越过段尾不再外推（别算出负 alpha）', () => {
    expect(seamFadeOf(clip, 3)).toBe(0);
    expect(seamFadeOf(clip, 3.5)).toBe(0);
  });

  it('淡出比段还长：从段首就已经在淡（不报错、不夹成负）', () => {
    const long = clipOf(1, { kind: 'fade', dur: 2 });
    // 淡出起点落在段首之前（1 − 2 = −1s），所以 t=0 已经是半程：1 − (0−(−1))/2
    expect(seamFadeOf(long, 0)).toBeCloseTo(0.5, 6);
    expect(seamFadeOf(long, 0.5)).toBeCloseTo(0.25, 6);
    expect(seamFadeOf(long, 1)).toBe(0);
  });
});