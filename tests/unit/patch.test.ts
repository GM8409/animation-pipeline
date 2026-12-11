// B3c · 改一条行为的两个数（纯函数）
//
// 这一组要证明的是"编辑不许把非法数据放到盘上"，所以每条非法输入都单独一条：
// 合成一条 `expect(...).toThrow()` 只看"抛了"，看不出是哪条约束接住的。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { validate } from '../../contract/validate';
import { ConflictError } from '../../runtime/conflict';
import { EditError, patchBehavior } from '../../host/app/patch';

const clipOf = (behaviors: unknown[]): Clip => {
  const raw = {
    id: 'c1',
    duration: 5,
    entry: [],
    exit: { kind: 'cut' },
    cam: { keys: [{ at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] },
    behaviors,
  };
  const result = validate(ClipSchema, raw, 'clips/c1.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const birth = (at = 0, dur = 0.4, bid = 'b1') => ({
  bid,
  id: 'A',
  action: 'appear',
  at,
  dur,
  params: { proto: 'card', x: 0, y: 0 },
});

const moveTo = (at: number, dur: number, bid: string) => ({
  bid,
  id: 'A',
  action: 'move',
  at,
  dur,
  params: { to: { x: 10, y: 0 } },
});

describe('patchBehavior · 合法的改法', () => {
  it('只改 dur：新 clip、原对象不动', () => {
    const clip = clipOf([birth(0, 0.4, 'b1'), moveTo(2, 1, 'b2')]);
    const next = patchBehavior(clip, 'b2', { dur: 2.5 });
    expect(next.behaviors[1]?.dur).toBe(2.5);
    expect(next.behaviors[1]?.at).toBe(2);
    // 不可变：调用方手里那份不能被动过，否则 store 里的旧快照和文件悄悄不一致
    expect(clip.behaviors[1]?.dur).toBe(1);
    expect(next).not.toBe(clip);
  });

  it('只改 at：dur 保留', () => {
    const clip = clipOf([birth(0, 0.4, 'b1'), moveTo(2, 1, 'b2')]);
    const next = patchBehavior(clip, 'b2', { at: 1.5 });
    expect(next.behaviors[1]?.at).toBe(1.5);
    expect(next.behaviors[1]?.dur).toBe(1);
  });

  it('落盘前统一 round4：1.23456 → 1.2346', () => {
    const clip = clipOf([birth(0, 0.4, 'b1'), moveTo(2, 1, 'b2')]);
    expect(patchBehavior(clip, 'b2', { at: 1.23456 }).behaviors[1]?.at).toBe(1.2346);
  });

  it('不排序：行为顺序保持文件顺序，不是按 at 重排', () => {
    const clip = clipOf([birth(0, 0.4, 'b1'), moveTo(3, 1, 'b2'), moveTo(1, 1, 'b3')]);
    const next = patchBehavior(clip, 'b3', { dur: 0.5 });
    expect(next.behaviors.map((behavior) => behavior.bid)).toEqual(['b1', 'b2', 'b3']);
  });
});

describe('patchBehavior · 该拒的', () => {
  it('bid 不存在：报 clip 与 bid，不静默返回原对象', () => {
    const clip = clipOf([birth()]);
    expect(() => patchBehavior(clip, 'b9', { dur: 1 })).toThrow(EditError);
    expect(() => patchBehavior(clip, 'b9', { dur: 1 })).toThrow(/c1.*b9/);
  });

  it('at 改到负数：拒', () => {
    const clip = clipOf([birth(1, 0.4, 'b1')]);
    expect(() => patchBehavior(clip, 'b1', { at: -0.1 })).toThrow(/b1" 的 at 不能为负/);
  });

  it('dur 拉到 0：拒（schema 也不收 0）', () => {
    const clip = clipOf([birth(1, 0.4, 'b1')]);
    expect(() => patchBehavior(clip, 'b1', { dur: 0 })).toThrow(/dur 必须大于 0/);
  });

  it('dur 拉长撞上同组后续块：走 B2 的冲突检测，报两条 bid', () => {
    const clip = clipOf([birth(0, 0.4, 'b1'), moveTo(2, 1, 'b2'), moveTo(3, 1, 'b3')]);
    // b2 原 2–3，拉到 3.5 就压住 b3 的 3–4
    expect(() => patchBehavior(clip, 'b2', { dur: 1.5 })).toThrow(ConflictError);
    expect(() => patchBehavior(clip, 'b2', { dur: 1.5 })).toThrow(/b2 与 b3/);
  });
});
