// B4b · 改取景关键帧：纯函数，四条拒法各一条（同 at / 不存在 / 零宽 / 删到空）
//
// 为什么每条都要撞一次：这四条都会走到 `/op` 之前，本地不拒就会变成"界面显示改了、文件没改"。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import { ClipSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import { camBlocksOf } from '../../runtime/channels';
import { addCamKey, delCamKey, keyAtOf, patchCamKey } from '../../host/cam/patchCam';

const demo = (): Clip => {
  const raw = JSON.parse(
    readFileSync(new URL('../../projects/demo/clips/intro.json', import.meta.url), 'utf8'),
  ) as unknown;
  const result = validate<Clip>(ClipSchema, raw, 'clips/intro.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

/** 单 key 的 demo（`at=0`，1920×1080）+ 一个 `at=1` 的更近 key。 */
const twoKeys = (): Clip => addCamKey(demo(), 1, { x: -480, y: -270, w: 960, h: 540 });

describe('patchCamKey · 改矩形不动 at', () => {
  it('改 at=0 的 rect，其它 key 原样', () => {
    const next = patchCamKey(twoKeys(), 0, { x: -100, y: -50, w: 200, h: 100 });
    expect(camBlocksOf(next)[0]?.rect).toEqual({ x: -100, y: -50, w: 200, h: 100 });
    expect(camBlocksOf(next)[1]?.rect).toEqual({ x: -480, y: -270, w: 960, h: 540 });
  });

  it('at 不存在：抛，指出是哪个时刻', () => {
    expect(() => patchCamKey(twoKeys(), 0.5, { x: 0, y: 0, w: 10, h: 10 })).toThrow(/0\.5s 没有取景关键帧/);
  });

  it('零宽：抛（画面消失不是一次正常编辑）', () => {
    expect(() => patchCamKey(twoKeys(), 0, { x: 0, y: 0, w: 0, h: 100 })).toThrow(/宽高必须为正/);
  });

  it('改完仍是合法 clip（顺序、结构都过 schema）', () => {
    const next = patchCamKey(twoKeys(), 1, { x: -500, y: -300, w: 1000, h: 600 });
    expect(validate<Clip>(ClipSchema, next, 'clips/intro.json').ok).toBe(true);
  });

  it('不动原对象：返回的是新 clip（调用方可以拿旧值做 undo）', () => {
    const before = twoKeys();
    const next = patchCamKey(before, 0, { x: 1, y: 2, w: 3, h: 4 });
    expect(camBlocksOf(before)[0]?.rect).toEqual({ x: -960, y: -540, w: 1920, h: 1080 });
    expect(next).not.toBe(before);
  });
});

describe('addCamKey / delCamKey', () => {
  it('插在第一个更晚的 key 之前（保持文件递增，不重排）', () => {
    const withMid = addCamKey(twoKeys(), 0.5, { x: 0, y: 0, w: 100, h: 100 });
    expect(camBlocksOf(withMid).map((key) => key.at)).toEqual([0, 0.5, 1]);
  });

  it('同 at：抛，不让两个 key 挤在同一刻', () => {
    expect(() => addCamKey(twoKeys(), 1, { x: 0, y: 0, w: 10, h: 10 })).toThrow(/已有关键帧/);
  });

  it('删中间那个，剩下两个都还在', () => {
    const withMid = addCamKey(twoKeys(), 0.5, { x: 0, y: 0, w: 100, h: 100 });
    const next = delCamKey(withMid, 0.5);
    expect(camBlocksOf(next).map((key) => key.at)).toEqual([0, 1]);
  });

  it('只剩一个时删：抛，没有关键帧就没有画面', () => {
    expect(() => delCamKey(demo(), 0)).toThrow(/只剩一个/);
  });
});

describe('keyAtOf · 这一刻在编辑哪个 key', () => {
  it('落在两个 key 之间：取前一个（撞在 key 上也算它）', () => {
    expect(keyAtOf(twoKeys(), 0.4)).toBe(0);
    expect(keyAtOf(twoKeys(), 1)).toBe(1);
  });

  it('早于第一个 key：取第一个，不返回空', () => {
    const later = addCamKey(addCamKey(demo(), 0.5, { x: 0, y: 0, w: 10, h: 10 }), 1, { x: 0, y: 0, w: 20, h: 20 });
    const shifted = delCamKey(later, 0);
    expect(keyAtOf(shifted, 0)).toBe(0.5);
  });
});

