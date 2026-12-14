// 「删一块」：删对了、删不到要报、删到最后一块也合法。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/clip';
import { removeBehavior } from '../../host/app/patch-remove.ts';

const clip = ClipSchema.parse({
  id: 'intro',
  duration: 3,
  entry: [],
  exit: { kind: 'fade', dur: 0.3 },
  channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: 0, y: 0, w: 1920, h: 1080 } }] }],
  behaviors: [
    { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0, w: 320, h: 200, opacity: [0, 1] } },
    { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 0.8, params: { to: { x: 40, y: 0 }, ease: 'inOut' } },
    { bid: 'b3', id: 'B', action: 'move', at: 0.4, dur: 0.8, params: { to: { x: 10, y: 0 }, ease: 'inOut' } },
  ],
});

describe('removeBehavior', () => {
  it('删中间那块：另外两块原样留着', () => {
    const next = removeBehavior(clip, 'b2');
    expect(next.behaviors.map((behavior) => behavior.bid)).toEqual(['b1', 'b3']);
  });

  it('不改传进来的那份（clip 是只读输入）', () => {
    removeBehavior(clip, 'b2');
    expect(clip.behaviors).toHaveLength(3);
  });

  it('bid 不存在：报出来，不悄悄当成功', () => {
    expect(() => removeBehavior(clip, 'b9')).toThrow(/b9/);
  });

  it('删到一条不剩也合法（这一段里它不出现）', () => {
    const onlyB = removeBehavior(removeBehavior(clip, 'b2'), 'b1');
    expect(onlyB.behaviors.map((behavior) => behavior.bid)).toEqual(['b3']);
    const none = removeBehavior(onlyB, 'b3');
    expect(none.behaviors).toEqual([]);
  });
});
