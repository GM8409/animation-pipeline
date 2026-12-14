// B3c · 改一条行为的两个数（纯函数）
//
// 这一组要证明的是"编辑不许把非法数据放到盘上"，所以每条非法输入都单独一条：
// 合成一条 `expect(...).toThrow()` 只看"抛了"，看不出是哪条约束接住的。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { validate } from '../../contract/validate';
import { ConflictError } from '../../runtime/conflict';
import { EditError, clearPose, patchBehavior } from '../../host/app/patch';
import { addBehavior } from '../../host/app/patch-add';
import { blankBlockOf, freeStartOf, newBlockFor } from '../../host/app/add-block';

const clipOf = (behaviors: unknown[]): Clip => {
  const raw = {
    id: 'c1',
    duration: 5,
    entry: [],
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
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

describe('复位姿态（F7，draw 的 `#skPoseReset`）', () => {
  const posed = (): Clip =>
    clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.3, params: { proto: 'arm', x: 0, y: 0 } },
      { bid: 'b2', id: 'A', action: 'pose:fore', at: 0.4, dur: 0.5, params: { deg: 30 } },
      { bid: 'b3', id: 'A', action: 'pose:upper', at: 0.4, dur: 0.5, params: { deg: -10 } },
      { bid: 'b4', id: 'A', action: 'move', at: 1.2, dur: 0.4, params: { to: { x: 10, y: 0 } } },
    ]);

  it('删掉全部 `pose:<骨>`，别的行为一根不动', () => {
    const out = clearPose(posed());
    expect(out.removed).toBe(2);
    expect(out.clip.behaviors.map((item) => item.action)).toEqual(['appear', 'move']);
  });

  it('一块都没有时返回同一份（调用方据此跳过写盘，不刷空 /op）', () => {
    const clip = posed();
    const once = clearPose(clip).clip;
    const again = clearPose(once);
    expect(again.removed).toBe(0);
    expect(again.clip).toBe(once);
  });
});

describe('加一块（add.behavior）', () => {
  const base = (): Clip =>
    clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
      { bid: 'b2', id: 'A', action: 'move', at: 1, dur: 0.5, params: { to: { x: 40, y: 0 } } },
    ]);

  it('落到末尾，bid 按现有最大号顺延（b2 → b3），参数过 schema', () => {
    const out = addBehavior(base(), { id: 'A', action: 'move', at: 2, dur: 0.6, params: { to: { x: 10, y: 10 } } });
    expect(out.behaviors.map((item) => item.bid)).toEqual(['b1', 'b2', 'b3']);
    expect(out.behaviors[2]?.params).toEqual({ to: { x: 10, y: 10 } });
  });

  it('at / dur 统一 round4', () => {
    const out = addBehavior(base(), { id: 'A', action: 'type', at: 1.23456, dur: 0.33333, params: { text: '甲' } });
    expect(out.behaviors[2]?.at).toBe(1.2346);
    expect(out.behaviors[2]?.dur).toBe(0.3333);
  });

  it('不收第二条 appear：实例的出生点只有一个', () => {
    expect(() => addBehavior(base(), { id: 'A', action: 'appear', at: 3, dur: 0.3, params: { proto: 'card', x: 0, y: 0 } })).toThrow(/两个出生点/);
  });

  it('收表外动作（vanish）：求值器不认，落盘只会"能点画面不动"', () => {
    expect(() => addBehavior(base(), { id: 'A', action: 'vanish', at: 2, dur: 0.3, params: {} })).toThrow(/不在参数表里/);
  });

  it('参数不合 schema：报字段路径，不落半份', () => {
    expect(() => addBehavior(base(), { id: 'A', action: 'morph', at: 2, dur: 0.3, params: { to: {} } })).toThrow(/to\.w/);
  });

  it('dur 不是正数 / at 为负：拒', () => {
    expect(() => addBehavior(base(), { id: 'A', action: 'emphasize', at: 2, dur: 0, params: {} })).toThrow(/dur/);
    expect(() => addBehavior(base(), { id: 'A', action: 'emphasize', at: -1, dur: 0.3, params: {} })).toThrow(/at/);
  });

  it('新块压在另一块的时间范围里：走冲突检测', () => {
    const clip = clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
      { bid: 'b2', id: 'A', action: 'move', at: 1, dur: 1, params: { to: { x: 40, y: 0 } } },
    ]);
    expect(() => addBehavior(clip, { id: 'A', action: 'move', at: 1.2, dur: 0.4, params: { to: { x: 0, y: 0 } } })).toThrow(ConflictError);
  });
});

describe('加一块的默认值（blankBlockOf）', () => {
  const seed = { x: 100, y: 50, w: 80, h: 40 };

  it('move 往右下挪 1/4 个宽高：加块要能看出变化', () => {
    expect(blankBlockOf('move', 'A', 1, seed).params).toEqual({ to: { x: 120, y: 60 } });
  });

  it('morph 宽高各放大 20%', () => {
    expect(blankBlockOf('morph', 'A', 1, seed).params).toEqual({ to: { w: 96, h: 48 } });
  });

  it('起点取播放头、不取 0；负值兜到 0', () => {
    expect(blankBlockOf('emphasize', 'A', 2.5, seed).at).toBe(2.5);
    expect(blankBlockOf('emphasize', 'A', -1, seed).at).toBe(0);
  });
});

describe('加一块的落点（freeStartOf / newBlockFor）', () => {
  // 这就是剪辑页真实的那段：A 的 appear 0+0.4、move 0.4+0.8，播放头停在 0.58。
  const intro = (): Clip =>
    clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: -360, y: -100 } },
      { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 0.8, params: { to: { x: -160, y: -100 } } },
      { bid: 'b3', id: 'T:line1', action: 'appear', at: 1, dur: 0.3, params: { proto: 'text', x: -240, y: 40 } },
    ]);

  it('空轨道：就落在播放头，不挪', () => {
    expect(freeStartOf(intro(), 'nobody', 'move', 0.58, 0.6)).toEqual({ at: 0.58, dur: 0.6, moved: false });
  });

  it('撞上同实例的 move：顺延到它末尾（0.58 → 1.2），并说出来挪过', () => {
    const spot = freeStartOf(intro(), 'A', 'move', 0.58, 0.6);
    expect(spot.at).toBe(1.2);
    expect(spot.moved).toBe(true);
  });

  it('不同组（type 写 content）不算撞：就停在播放头', () => {
    expect(freeStartOf(intro(), 'A', 'type', 0.58, 0.6).at).toBe(0.58);
  });

  it('顺延出来的位置能真的落盘：addBehavior 不报浮点尘的假冲突', () => {
    const clip = intro();
    const spot = freeStartOf(clip, 'A', 'move', 0.58, 0.6);
    const out = addBehavior(clip, { id: 'A', action: 'move', at: spot.at, dur: spot.dur, params: { to: { x: -80, y: -50 } } });
    expect(out.behaviors.at(-1)?.at).toBe(1.2);
  });

  it('顺延会顶到段长：dur 被压到贴合，不留越界块', () => {
    const clip = clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
      { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 4, params: { to: { x: 40, y: 0 } } },
    ]);
    const spot = freeStartOf(clip, 'A', 'move', 0.5, 0.6);
    expect(spot.at).toBe(4.4);
    expect(spot.dur).toBe(0.6);
  });

  it('newBlockFor 一把交齐：默认参数 + 顺延后的时刻', () => {
    const block = newBlockFor(intro(), 'A', 'move', 0.58, { x: -360, y: -100, w: 320, h: 200 });
    expect(block.at).toBe(1.2);
    expect(block.action).toBe('move');
    expect(block.params).toEqual({ to: { x: -280, y: -50 } });
  });

  it('连点几个动词：一块接一块往后追加，不叠在播放头那一格', () => {
    // 手测路径：播放头还在 0.58，连点 morph / type / emphasize。
    // 三条块写的键互不相干，只按"撞键才顺延"会全落在 0.58 —— 时间轴上像只有一块。
    let clip = intro();
    const seed = { x: 0, y: 0, w: 320, h: 200 };
    const ats: number[] = [];
    for (const verb of ['morph', 'type', 'emphasize'] as const) {
      const block = newBlockFor(clip, 'A', verb, 0.58, seed);
      ats.push(block.at);
      clip = addBehavior(clip, { id: 'A', action: verb, at: block.at, dur: block.dur, params: block.params });
    }
    // A 已有块停在 1.2，之后每块默认 0.6 长
    expect(ats).toEqual([1.2, 1.8, 2.4]);
  });

  it('播放头在末尾之后：用播放头，不往回退到已讲完的地方', () => {
    const block = newBlockFor(intro(), 'A', 'morph', 3, { x: 0, y: 0, w: 320, h: 200 });
    expect(block.at).toBe(3);
  });

  it('段尾挤不下了：回到段首找空档，而不是硬塞一块越界的', () => {
    // move 铺满整段（0–5），再在 4.9 加一块 move：后面一丝不剩，放不下 0.2 的最短块。
    const filled = clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
      { bid: 'b2', id: 'A', action: 'move', at: 0, dur: 5, params: { to: { x: 40, y: 0 } } },
    ]);
    const spot = freeStartOf(filled, 'A', 'move', 4.9, 0.6);
    expect(spot.moved).toBe(true);
    expect(spot.at).toBeGreaterThanOrEqual(0);
    expect(spot.at + spot.dur).toBeLessThanOrEqual(5);
  });

  it('段首有整段空地：兜回段首就落得下（不越出段长）', () => {
    const late = clipOf([
      { bid: 'b1', id: 'A', action: 'move', at: 3, dur: 2, params: { to: { x: 40, y: 0 } } },
    ]);
    const spot = freeStartOf(late, 'A', 'move', 4.5, 0.6);
    expect(spot).toEqual({ at: 0, dur: 0.6, moved: true });
    const out = addBehavior(late, { id: 'A', action: 'move', at: spot.at, dur: spot.dur, params: { to: { x: 10, y: 10 } } });
    expect(out.behaviors.at(-1)?.at).toBe(0);
  });
});

