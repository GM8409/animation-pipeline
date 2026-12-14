// 2026-12-15 · 字幕 channel 的契约：text 是 channels 的第二支，不是 Clip 上的平行数组
//
// 负例逐条对应“会静默出错”的形状：
//   · bid 重复 = 轨上选不中 / 撤销错位（与行为块同一条纪律）；
//   · 块超出段长 = 永远不会被求值；
//   · 两条 text channel = “这段的字幕在哪”有两个答案，坞不知道改哪一条；
//   · dur ≤ 0 / size 过大 = schema 该拦在门口，不该等渲染出怪画面。
//
// **at 重叠是合法的**（对白压旁白、两句同时打上）：这条与 cam 的“严格递增”刻意不同，
// 所以正例里专门放了一条重叠的。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';

const wide = { x: -960, y: -540, w: 1920, h: 1080 };
const cam = (blocks: unknown[] = [{ bid: 'k0', at: 0, rect: wide }], id = 'cam') => ({ id, channel: 'cam', blocks });
const text = (blocks: unknown[], id = 'subs') => ({ id, channel: 'text', blocks });

const clipOf = (channels: unknown[]) => ({ id: 'c1', duration: 3, entry: [], exit: { kind: 'cut' }, channels, behaviors: [] });
const parse = (channels: unknown[]) => validate(ClipSchema, clipOf(channels), 'clips/c1.json');
const messages = (result: ReturnType<typeof parse>): string => (result.ok ? '' : JSON.stringify(result.errors));

describe('text channel · 正例', () => {
  it('一句字幕：能读回，文本与区间原样', () => {
    const result = parse([cam(), text([{ bid: 's1', at: 0.5, dur: 1.2, text: '重放的片' }])]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const subs = result.data.channels.find((channel) => channel.channel === 'text');
    expect(subs?.channel === 'text' ? subs.blocks[0]?.text : null).toBe('重放的片');
  });

  it('没有 text channel：照收（字幕可有可无，不像 cam 缺了就没画面）', () => {
    expect(parse([cam()]).ok).toBe(true);
  });

  it('两句重叠：照收（对白压旁白是真实需求，渲染顺序 = 文件顺序）', () => {
    expect(
      parse([cam(), text([{ bid: 's1', at: 0, dur: 2, text: '甲' }, { bid: 's2', at: 0, dur: 2, text: '乙' }])]).ok,
    ).toBe(true);
  });

  it('空文本也收：那是“先把时间点占住、一会儿填”', () => {
    expect(parse([cam(), text([{ bid: 's1', at: 0, dur: 1, text: '' }])]).ok).toBe(true);
  });
});

describe('text channel · 负例', () => {
  it('bid 重复：拒（块要能单独选中 / 撤销）', () => {
    const result = parse([cam(), text([{ bid: 's1', at: 0, dur: 1, text: 'a' }, { bid: 's1', at: 2, dur: 1, text: 'b' }])]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('bid 重复');
  });

  it('块越过段尾：拒（段外的时间不会被求值）', () => {
    const result = parse([cam(), text([{ bid: 's1', at: 2.5, dur: 1, text: 'a' }])]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('超出段长');
  });

  it('两条 text channel：拒（“这段的字幕在哪”只能有一个答案）', () => {
    const result = parse([cam(), text([{ bid: 's1', at: 0, dur: 1, text: 'a' }]), text([{ bid: 's2', at: 1, dur: 1, text: 'b' }], 'subs2')]);
    expect(result.ok).toBe(false);
    expect(messages(result)).toContain('至多一条');
  });

  it('dur = 0：拒（schema 的 DurationSchema）', () => {
    expect(parse([cam(), text([{ bid: 's1', at: 0, dur: 0, text: 'a' }])]).ok).toBe(false);
  });

  it('size 大过 0.4：拒（字号按输出高度比例，0.4 已经是“满屏一个字”）', () => {
    expect(parse([cam(), text([{ bid: 's1', at: 0, dur: 1, text: 'a', size: 0.9 }])]).ok).toBe(false);
  });

  it('多了个不认识的键：拒（strict）——别让手写的字段静默消失', () => {
    expect(parse([cam(), text([{ bid: 's1', at: 0, dur: 1, text: 'a', fontSize: 40 }])]).ok).toBe(false);
  });
});