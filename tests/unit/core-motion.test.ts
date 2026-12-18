// 只读换算：某一局部时刻上各通道关键帧写了什么（coreKeyChannels）、ease 集合（coreEasesAt）。
import { describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/clip-core';
import { coreActionSegments, coreEasesAt, coreKeyChannels, coreKeyTimes } from '../../contract/core-motion';

const clip = ClipCoreSchema.parse({
  id: 'intro',
  duration: 4,
  exit: { kind: 'cut' },
  instances: [
    {
      id: 'card',
      proto: 'card',
      existence: { at: 1, dur: 3 },
      placement: { x: 10, y: 20, rot: 0, scale: 1 },
      motion: {
        base: {
          x: [
            { t: 0, v: 100, ease: 'inOut' },
            { t: 2, v: 300 },
          ],
          y: [{ t: 0, v: 50 }],
          rot: [{ t: 1, v: 45, ease: 'hold' }],
        },
        bones: {
          fore: [{ t: 1, v: 30 }],
          arm: [{ t: 1, v: 15, ease: 'hold' }],
        },
      },
    },
  ],
});
const card = clip.instances[0]!;

describe('coreKeyChannels · 这一刻写了哪些通道', () => {
  it('t=0：x 的 ease 是 inOut，y 缺省 = linear；没在 t=0 写帧的通道不冒充进来', () => {
    expect(coreKeyChannels(card, 0)).toEqual([
      { group: 'base', label: 'x', v: 100, ease: 'inOut' },
      { group: 'base', label: 'y', v: 50, ease: 'linear' },
    ]);
  });

  it('t=1：只有那一刻真正有关键帧的通道，base 按固定顺序、骨按 id 字典序', () => {
    expect(coreKeyChannels(card, 1)).toEqual([
      { group: 'base', label: 'rot', v: 45, ease: 'hold' },
      { group: 'bone', label: 'arm', v: 15, ease: 'hold' },
      { group: 'bone', label: 'fore', v: 30, ease: 'linear' },
    ]);
  });

  it('没写帧的时刻返回空；跨通道聚合的时间点仍是 coreKeyTimes', () => {
    expect(coreKeyChannels(card, 1.5)).toEqual([]);
    expect(coreKeyTimes(card)).toEqual([0, 1, 2]);
  });
});

describe('coreEasesAt · 同一时刻的 ease 集合', () => {
  it('一致时只有一个；混合时按 linear→inOut→hold 排开；没帧时为空', () => {
    expect(coreEasesAt(card, 0)).toEqual(['linear', 'inOut']);
    expect(coreEasesAt(card, 1)).toEqual(['linear', 'hold']);
    expect(coreEasesAt(card, 2)).toEqual(['linear']);
    expect(coreEasesAt(card, 1.5)).toEqual([]);
  });
});

describe('coreActionSegments · 动作段（♦---♦ 之间的过渡）', () => {
  const withMotion = (motion: unknown) =>
    ClipCoreSchema.parse({
      id: 'intro',
      duration: 4,
      exit: { kind: 'cut' },
      instances: [
        {
          id: 'card',
          proto: 'card',
          existence: { at: 1, dur: 3 },
          placement: { x: 0, y: 0, rot: 0, scale: 1 },
          motion,
        },
      ],
    }).instances[0]!;

  it('单帧不动 / 前后值相同不算动作；值变化才出段，且 base 与 bones 各记各的', () => {
    expect(coreActionSegments(card)).not.toEqual([]);
    const still = withMotion({ base: { x: [{ t: 0, v: 10 }, { t: 2, v: 10 }] } });
    expect(coreActionSegments(still)).toEqual([]);
    const mixed = withMotion({
      base: { x: [{ t: 0, v: 0 }, { t: 2, v: 100 }] },
      bones: { arm: [{ t: 0, v: 0 }, { t: 1, v: 30 }, { t: 2, v: 30 }] },
    });
    expect(coreActionSegments(mixed)).toEqual([
      { from: 0, to: 1, base: true, bones: true, hold: false },
      { from: 1, to: 2, base: true, bones: false, hold: false },
    ]);
  });

  it('只有一颗关键帧不出段；起点 ease=hold 的定格式保持也算一段（hold=true）', () => {
    expect(coreActionSegments(withMotion({ base: { x: [{ t: 0, v: 0 }] } }))).toEqual([]);
    const held = withMotion({ base: { x: [{ t: 0, v: 0, ease: 'hold' }, { t: 2, v: 100 }] } });
    expect(coreActionSegments(held)).toEqual([{ from: 0, to: 2, base: true, bones: false, hold: true }]);
  });
});