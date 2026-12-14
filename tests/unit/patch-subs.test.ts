// 字幕块的增 / 改 / 删（纯函数）：三条约束都在这里断，不等写盘去报 400
//
// 重点不是在测"能改"，而是在测**边界上不报错、也不悄悄越界**：
//   · 落在段尾放不下 → 夹住（拖出一半报错的手感比夹住差得多）；
//   · 第一次加字幕 → 自己补一条 text channel（调用方不该记"先看看有没有那条轨"）；
//   · 删光了块 → 轨留着（轨在不在不影响画面，删了又建会让 id 漂）。
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip.ts';
import { textBlocksOf } from '../../runtime/channels.ts';
import { addSub, nextSubBid, patchSub, removeSub, subsCovering } from '../../host/app/patch-subs.ts';

const wide = { x: -960, y: -540, w: 1920, h: 1080 };

const clipOf = (channels: Clip['channels'] = [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: wide }] }]): Clip => ({
  id: 'c1',
  duration: 3,
  entry: [],
  exit: { kind: 'cut' },
  channels,
  behaviors: [],
});

describe('addSub', () => {
  it('第一次加：自己补一条 text channel，块落在 at', () => {
    const next = addSub(clipOf(), { at: 1, text: '嗨' });
    expect(next.channels).toHaveLength(2);
    expect(textBlocksOf(next)).toEqual([{ bid: 's1', at: 1, dur: 1.5, text: '嗨' }]);
  });

  it('第二次加：不再新建轨，bid 顺延到 s2', () => {
    const once = addSub(clipOf(), { at: 0, text: 'a' });
    const twice = addSub(once, { at: 1.5, text: 'b' });
    expect(twice.channels).toHaveLength(2);
    expect(textBlocksOf(twice).map((block) => block.bid)).toEqual(['s1', 's2']);
  });

  it('落在段尾放不下：夹住，不报错（3s 段 + 2s 块 落在 2.5）', () => {
    const next = addSub(clipOf(), { at: 2.5, dur: 2, text: 'a' });
    const block = textBlocksOf(next)[0];
    expect(block?.at).toBe(1);
    expect(block?.dur).toBe(2);
    expect((block?.at ?? 0) + (block?.dur ?? 0)).toBeLessThanOrEqual(3);
  });

  it('at 为负：拒（不是夹住——负的起点是调用方的错）', () => {
    expect(() => addSub(clipOf(), { at: -1, text: 'a' })).toThrow(/不能为负/);
  });
});

describe('patchSub', () => {
  const seeded = addSub(clipOf(), { at: 0.5, dur: 1, text: '原文' });

  it('改文字：其余字段不动', () => {
    const next = patchSub(seeded, 's1', { text: '改过' });
    expect(textBlocksOf(next)[0]).toEqual({ bid: 's1', at: 0.5, dur: 1, text: '改过' });
  });

  it('拖时间：at 变了、dur 不变', () => {
    const next = patchSub(seeded, 's1', { at: 1.2 });
    expect(textBlocksOf(next)[0]).toMatchObject({ at: 1.2, dur: 1 });
  });

  it('拖过段尾：夹住（3s 段拖到 2.9、块长 1 → at 落 2）', () => {
    const next = patchSub(seeded, 's1', { at: 2.9 });
    expect(textBlocksOf(next)[0]?.at).toBe(2);
  });

  it('dur 改成 0：拒', () => {
    expect(() => patchSub(seeded, 's1', { dur: 0 })).toThrow(/必须大于 0/);
  });

  it('bid 不存在：拒（静默什么都不改比报错更难查）', () => {
    expect(() => patchSub(seeded, 's9', { text: 'x' })).toThrow(/没有字幕块/);
  });
});

describe('removeSub', () => {
  it('删掉一块：轨还在（块空了也不删轨）', () => {
    const seeded = addSub(clipOf(), { at: 0, text: 'a' });
    const next = removeSub(seeded, 's1');
    expect(textBlocksOf(next)).toHaveLength(0);
    expect(next.channels.some((channel) => channel.channel === 'text')).toBe(true);
  });

  it('bid 不存在：拒', () => {
    expect(() => removeSub(clipOf(), 's1')).toThrow(/没有字幕块/);
  });
});

describe('辅助', () => {
  it('nextSubBid 取最大号 +1，不被删过的号复读', () => {
    const seeded = addSub(addSub(clipOf(), { at: 0 }), { at: 1 });
    const cut = removeSub(seeded, 's1');
    expect(nextSubBid(cut)).toBe('s3');
  });

  it('subsCovering：区间左闭右开（块尾那一刻不算）', () => {
    const seeded = addSub(clipOf(), { at: 1, dur: 1, text: 'a' });
    expect(subsCovering(seeded, 1)).toHaveLength(1);
    expect(subsCovering(seeded, 1.999)).toHaveLength(1);
    expect(subsCovering(seeded, 2)).toHaveLength(0);
    expect(subsCovering(seeded, 0.999)).toHaveLength(0);
  });
});