// 改段长：缩段夹住块、拉长不动块
//
// 这一层的价值全在"缩"那半边：段尾往外推不会伤到任何块，往里收则必然有块越界。
// 口径定为**夹住**（不报错）——报错的话人会卡在"我改个数字，你让我先自己删块"。
// 但夹完必须重新过冲突检测：两块被压到同一时刻是真事，静默留下两块同时生效的 move 更糟。
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip.ts';
import { ClipSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { setClipDuration } from '../../host/app/patch-duration.ts';
import { textBlocksOf } from '../../runtime/channels.ts';

const wide = { x: -960, y: -540, w: 1920, h: 1080 };

const clipOf = (over: Partial<Clip> = {}): Clip => ({
  id: 'c1',
  duration: 3,
  entry: [],
  exit: { kind: 'cut' },
  channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: wide }] }],
  behaviors: [
    { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.3, params: { proto: 'card', x: 0, y: 0 } },
    { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 0.8, params: { to: { x: 10, y: 10 } } },
  ] as Clip['behaviors'],
  ...over,
});

describe('setClipDuration · 拉长', () => {
  it('块一个都不动', () => {
    const { clip: next } = setClipDuration(clipOf(), 6);
    expect(next.duration).toBe(6);
    expect(next.behaviors).toEqual(clipOf().behaviors);
  });
});

describe('setClipDuration · 缩段', () => {
  it('越界的行为块被夹进段内（at+dur ≤ 新段长）', () => {
    const { clip: next, squeezed } = setClipDuration(clipOf(), 1);
    for (const behavior of next.behaviors) {
      expect(behavior.at + behavior.dur).toBeLessThanOrEqual(1 + 1e-9);
    }
    // 回执要能说出"夹了几块"：b2 被截短，b1 本来就在 0.4 以内
    expect(squeezed).toBe(1);
  });

  it('起点就超过新段长的块被拉回段尾前一格', () => {
    const { clip: next } = setClipDuration(clipOf(), 0.5);
    const move = next.behaviors.find((behavior) => behavior.bid === 'b2');
    expect(move?.at).toBeLessThanOrEqual(0.5);
    expect((move?.at ?? 0) + (move?.dur ?? 0)).toBeLessThanOrEqual(0.5 + 1e-9);
  });

  it('取景块 at 夹到段尾（cam 块没有 dur）', () => {
    const base = clipOf();
    const cam = base.channels[0] as Extract<Clip['channels'][number], { channel: 'cam' }>;
    const { clip: next } = setClipDuration({ ...base, channels: [{ ...cam, blocks: [{ bid: 'k0', at: 0, rect: wide }, { bid: 'k1', at: 2.8, rect: wide }] }] }, 1);
    const blocks = (next.channels[0] as typeof cam).blocks;
    expect(blocks[1]?.at).toBe(1);
  });

  it('字幕块一起夹（越段的 dur 截到段尾）', () => {
    const base = clipOf({
      channels: [
        { id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: wide }] },
        { id: 'subs', channel: 'text', blocks: [{ bid: 's1', at: 2, dur: 1, text: 'a' }] },
      ],
    });
    const { clip: next } = setClipDuration(base, 2.5);
    const block = textBlocksOf(next)[0];
    expect((block?.at ?? 0) + (block?.dur ?? 0)).toBeLessThanOrEqual(2.5 + 1e-9);
  });
});

describe('setClipDuration · 拒绝的三种', () => {
  it('段太短：拒（0.2s 以下排不下一帧）', () => {
    expect(() => setClipDuration(clipOf(), 0.1)).toThrow(/至少/);
  });

  it('没变：拒（不该产生一条命令）', () => {
    expect(() => setClipDuration(clipOf(), 3)).toThrow(/没变/);
  });

  it('不是有限数：拒', () => {
    expect(() => setClipDuration(clipOf(), Number.NaN)).toThrow(/有限数/);
  });
});

describe('setClipDuration · 结果仍过 schema', () => {
  it('缩到 1s 之后整份 clip 仍然合法', () => {
    const { clip: next } = setClipDuration(clipOf(), 1);
    const checked = validate(ClipSchema, next, 'clips/c1.json');
    expect(checked.ok).toBe(true);
  });
});