// B6c · 造 / 删实例：数据层的两个纯函数
//
// 口径（arch-1 B8 推论 1）：文件里没有实例表，实例就是"某个 id 的若干条行为"。
// 所以"新增实例"= 加一条 `appear`，"删除实例"= 它的全部行为一起走。
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import { addInstance, freshId, removeInstance } from '../../host/app/patch';

const clipOf = (behaviors: unknown[]): Clip =>
  ({
    id: 'c1',
    duration: 3,
    entry: [],
    exit: { kind: 'fade', dur: 0.3 },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  }) as unknown as Clip;

const birth = (id: string) => ({
  bid: 'b1',
  id,
  action: 'appear',
  at: 0,
  dur: 0.4,
  params: { proto: 'card', x: -360, y: -100, w: 320, h: 200 },
});

const moveTo = (id: string) => ({
  bid: 'b2',
  id,
  action: 'move',
  at: 0.4,
  dur: 0.8,
  params: { to: { x: -160, y: -100 } },
});

describe('freshId', () => {
  it('没被占用就原样；占用了顺延成 -2、-3', () => {
    const clip = clipOf([birth('A'), birth('A-2')]);
    expect(freshId(clip, 'Z')).toBe('Z');
    expect(freshId(clip, 'A')).toBe('A-3');
  });
});

describe('addInstance', () => {
  it('加一条 appear：bid 接在现有最大数字后面，尺寸不写（fig 自己量）', () => {
    const clip = clipOf([birth('A'), moveTo('A')]);
    const next = addInstance(clip, { id: 'B', proto: 'card', x: 100, y: 200, at: 0.5 });
    const added = next.behaviors.at(-1)!;
    expect(added.bid).toBe('b3');
    expect(added.id).toBe('B');
    expect(added.action).toBe('appear');
    expect(added.at).toBe(0.5);
    expect(added.params).toEqual({ proto: 'card', x: 100, y: 200 });
    // 原有两条一个字节没动
    expect(next.behaviors.slice(0, 2)).toEqual(clip.behaviors);
  });

  it('重名会顺延，不会把两条行为挤进同一条泳道', () => {
    const clip = clipOf([birth('card')]);
    const next = addInstance(clip, { id: 'card', proto: 'card', x: 0, y: 0, at: 0 });
    expect(next.behaviors.at(-1)!.id).toBe('card-2');
  });

  it('at 为负直接拒（schema 也不收）', () => {
    const clip = clipOf([birth('A')]);
    expect(() => addInstance(clip, { id: 'B', proto: 'card', x: 0, y: 0, at: -1 })).toThrow(/不能为负/);
  });
});

describe('removeInstance', () => {
  it('删一个实例 = 它的全部行为一起走，别的实例不动', () => {
    const clip = clipOf([birth('A'), moveTo('A'), birth('B'), moveTo('B')]);
    const next = removeInstance(clip, 'A');
    expect(next.behaviors.map((behavior) => behavior.id)).toEqual(['B', 'B']);
  });

  it('没有这个实例就报错（静默返回原样最难查）', () => {
    const clip = clipOf([birth('A')]);
    expect(() => removeInstance(clip, 'Z')).toThrow(/没有实例/);
  });
});
