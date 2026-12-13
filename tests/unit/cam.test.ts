// B4a · 取景插值：单 key 不进插值、端点夹取、中间线性、顺序由 schema 管
//
// 这一组只用纯函数，不建 stage：插值出错的典型症状是"某个瞬间跳一帧"，
// 用 stage 去看很难定位；把四个数直接比出来，错在哪个分量一眼就能看出来。
import { describe, expect, it } from 'vitest';
import { camAt } from '../../runtime/cam';
import type { CamKey } from '../../runtime/cam';
import { ClipSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';

const wide = { x: -960, y: -540, w: 1920, h: 1080 };
const tight = { x: -480, y: -270, w: 960, h: 540 };
const key = (at: number, rect: typeof wide): CamKey => ({ at, rect });

const clipWith = (keys: unknown[]) => ({
  id: 'c1',
  duration: 5,
  entry: [],
  exit: { kind: 'cut' },
  // 2026-12-14：cam 变成 channel 的一条，块多一个 bid（轨道上要能单独选中）。
  channels: [
    {
      id: 'cam',
      channel: 'cam',
      blocks: (keys as CamKey[]).map((item, i) => ({ bid: `k${i}`, at: item.at, rect: item.rect })),
    },
  ],
  behaviors: [],
});

describe('camAt · 夹具本身是对的', () => {
  it('单 key：返回同一个 rect 引用（不走插值代码）', () => {
    const keys = [key(0, wide)];
    expect(camAt(keys, 2.5)).toBe(wide);
  });

  it('落在首 key 之前 / 末 key 之后：夹取端点，不外推', () => {
    const keys = [key(1, wide), key(3, tight)];
    expect(camAt(keys, 0)).toBe(wide);
    expect(camAt(keys, 9)).toBe(tight);
  });
});

describe('camAt · 中间是线性（四个分量一起）', () => {
  it('p=0.5：每个分量都取中点', () => {
    const keys = [key(0, wide), key(2, tight)];
    expect(camAt(keys, 1)).toEqual({ x: -720, y: -405, w: 1440, h: 810 });
  });

  it('p=0.25：只动四分之一（不是"到点才变"）', () => {
    const keys = [key(0, wide), key(2, tight)];
    expect(camAt(keys, 0.5)).toEqual({ x: -840, y: -472.5, w: 1680, h: 945 });
  });

  it('三个 key：落在第二段就用第二段的两端，不混第一段', () => {
    const far = { x: 0, y: 0, w: 400, h: 400 };
    const keys = [key(0, wide), key(1, tight), key(3, far)];
    expect(camAt(keys, 2)).toEqual({ x: -240, y: -135, w: 680, h: 470 });
  });

  it('端点严格等于 key（不是"接近"）：插值不该在 key 上偏 1e-4', () => {
    const keys = [key(0, wide), key(2, tight)];
    expect(camAt(keys, 0)).toBe(wide);
    expect(camAt(keys, 2)).toBe(tight);
  });

  it('空 keys：直接抛，返回一个"默认取景"会让人以为是数据对了', () => {
    expect(() => camAt([], 1)).toThrow(/没有任何关键帧/);
  });
});

describe('顺序 · 由 schema 管，不在 camAt 里静默排序', () => {
  const parse = (keys: unknown[]) => validate(ClipSchema, clipWith(keys), 'clips/c1.json');

  it('降序被拒，且指出是哪两个 key', () => {
    const result = parse([{ at: 2, rect: wide }, { at: 1, rect: tight }]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(JSON.stringify(result.errors)).toContain('严格递增');
    expect(JSON.stringify(result.errors)).toContain('blocks[0]=2');
  });

  it('两个 key 同 at 也被拒（插值会除零）', () => {
    const result = parse([{ at: 1, rect: wide }, { at: 1, rect: tight }]);
    expect(result.ok).toBe(false);
  });

  it('升序照收：单 key 与多 key 都合法', () => {
    expect(parse([{ at: 0, rect: wide }]).ok).toBe(true);
    expect(parse([{ at: 0, rect: wide }, { at: 2, rect: tight }]).ok).toBe(true);
  });
});
