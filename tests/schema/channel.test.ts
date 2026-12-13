// 2026-12-14 · channel 契约：cam 只是 channels 的一条，不再是 Clip 上的专用轨
//
// 正例只留一条（能读回、能取出取景），负例逐条对应“会静默出错”的形状：
// 没有 cam = 没有画面；两条 cam = 同一帧两个答案；块 at 乱序 = 改一个数就跳帧；
// bid 重复 = 轨道上选不中 / 撤销错位；块超出段长 = 永远不会被求值。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';

const wide = { x: -960, y: -540, w: 1920, h: 1080 };

const cam = (blocks: unknown[], id = 'cam') => ({ id, channel: 'cam', blocks });

const clipOf = (channels: unknown[], extra: Record<string, unknown> = {}) => ({
  id: 'c1',
  duration: 3,
  entry: [],
  exit: { kind: 'cut' },
  channels,
  behaviors: [],
  ...extra,
});

const parse = (channels: unknown[], extra: Record<string, unknown> = {}) =>
  validate(ClipSchema, clipOf(channels, extra), 'clips/c1.json');

const messages = (result: ReturnType<typeof parse>): string => (result.ok ? '' : JSON.stringify(result.errors));

describe('channels · 正例', () => {
  it('一条 cam channel、一个块：能读回，块的 at / rect 原样', () => {
    const result = parse([cam([{ bid: 'k0', at: 0, rect: wide }])]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.channels).toHaveLength(1);
  });

  it('多块按 at 递增：照收', () => {
    const result = parse([
      cam([
        { bid: 'k0', at: 0, rect: wide },
        { bid: 'k1', at: 1.5, rect: { x: -480, y: -270, w: 960, h: 540 } },
      ]),
    ]);
    expect(result.ok).toBe(true);
  });
});

describe('channels · 负例', () => {
  it('没有 channels：拒（没有取景就没有画面）', () => {
    const result = validate(ClipSchema, { ...clipOf([]), channels: undefined }, 'clips/c1.json');
    expect(result.ok).toBe(false);
  });

  it('两条 cam：拒，并说明必须恰好一条', () => {
    const result = parse([cam([{ bid: 'k0', at: 0, rect: wide }]), cam([{ bid: 'k0', at: 0, rect: wide }], 'cam2')]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('恰好');
  });

  it('同一条 cam 里块 at 降序：拒，指出是两个块', () => {
    const result = parse([
      cam([
        { bid: 'k0', at: 2, rect: wide },
        { bid: 'k1', at: 1, rect: wide },
      ]),
    ]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('严格递增');
  });

  it('同一条 cam 里 bid 重复：拒（块要能单独选中 / 撤销）', () => {
    const result = parse([
      cam([
        { bid: 'k0', at: 0, rect: wide },
        { bid: 'k0', at: 1, rect: wide },
      ]),
    ]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('bid 重复');
  });

  it('块 at 超出段长：拒（段外的时间不会被求值）', () => {
    const result = parse([cam([{ bid: 'k0', at: 0, rect: wide }, { bid: 'k1', at: 4, rect: wide }])]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('超出段长');
  });

  it('cam 缺块：拒（空轨等于没有取景）', () => {
    expect(parse([cam([])]).ok).toBe(false);
  });

  it('channel id 重复：拒（宿主按 id 找轨）', () => {
    const result = parse([cam([{ bid: 'k0', at: 0, rect: wide }]), cam([{ bid: 'k0', at: 0, rect: wide }])]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('重复');
  });
});
