// 成片导出运行时：任意帧转场（PPT 页间复用）与 PPT 自动拍点模型。
import { describe, expect, it } from 'vitest';
import type { ClipCore, ClipInstance } from '../../contract/schema/clip-core.ts';
import { clipFrameAt, filmFrameAt, transitionBetweenFrames } from '../../runtime/film.ts';
import { autoClipBeats, clipPptPlan, filmPptPlans, pptEntryTime } from '../../runtime/film-ppt.ts';

const cardInstance = (id: string, x: number): ClipInstance => ({
  id,
  proto: '',
  existence: { at: 0, dur: 3 },
  placement: { x, y: 540, rot: 0, scale: 1 },
  card: {
    width: 200,
    height: 120,
    radius: 16,
    fill: '#3d5a80',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
});

const keyClip = (duration: number, keys: number[], transitionIn?: ClipCore['transitionIn']): ClipCore => ({
  id: 'k',
  duration,
  ...(transitionIn === undefined ? {} : { transitionIn }),
  exit: { kind: 'cut' },
  instances: [
    {
      id: 'a',
      proto: '',
      existence: { at: 0, dur: duration },
      placement: { x: 100, y: 540, rot: 0, scale: 1 },
      motion: {
        base: {
          x: keys.map((t, i) => ({ t, v: 100 + i * 100 })),
        },
      },
      card: {
        width: 100,
        height: 80,
        radius: 8,
        fill: '#3d5a80',
        borderWidth: 1,
        borderColor: '#ffffff',
      },
    },
  ],
});

describe('transitionBetweenFrames · 任意两帧转场', () => {
  it('morph 两帧中点与 filmFrameAt 跨段中点的同一实例一致', () => {
    const a: ClipCore = { id: 'a', duration: 2, background: '#111111', exit: { kind: 'cut' }, instances: [cardInstance('c', 300)] };
    const b: ClipCore = {
      id: 'b',
      duration: 2,
      background: '#222222',
      transitionIn: { kind: 'morph', dur: 1 },
      exit: { kind: 'cut' },
      instances: [cardInstance('c', 700)],
    };
    const from = clipFrameAt(a, a.duration, 0);
    const to = clipFrameAt(b, 0.5, 1);
    const mixed = transitionBetweenFrames(from, to, { kind: 'morph', dur: 1 }, 0.5);
    const film = filmFrameAt([a, b], 2.5) as NonNullable<ReturnType<typeof filmFrameAt>>;
    expect(mixed.transition?.kind).toBe('morph');
    expect(mixed.layers[0]?.state.base.x).toBeCloseTo(500, 5);
    expect(mixed.layers[0]?.state.base.x).toBeCloseTo(film.layers[0]?.state.base.x ?? NaN, 5);
    expect(mixed.background).toBe('#222222');
  });

  it('reveal 返回 scenes（旧帧全幅底 + 新帧圆内在上层）', () => {
    const a: ClipCore = { id: 'a', duration: 2, background: '#f7f1e3', exit: { kind: 'cut' }, instances: [] };
    const b: ClipCore = { id: 'b', duration: 2, background: '#0c111b', exit: { kind: 'cut' }, instances: [] };
    const mixed = transitionBetweenFrames(clipFrameAt(a, 2, 0), clipFrameAt(b, 0.4, 1), { kind: 'reveal', dur: 1 }, 0.5);
    expect(mixed.scenes?.length).toBe(2);
    expect(mixed.scenes?.[0]?.background).toBe('#f7f1e3');
    expect(mixed.scenes?.[1]?.circle).toEqual({ ox: 1, oy: 0, radius: 0.5 });
    expect(mixed.transition?.kind).toBe('reveal');
  });
});

describe('autoClipBeats · 显式自动落拍 与 clipPptPlan · 拍点计划', () => {
  it('入口转场结束时刻 = entryT；首页不吃 transitionIn', () => {
    const clip: ClipCore = { ...keyClip(3, [0, 1]), transitionIn: { kind: 'morph', dur: 0.8 } };
    expect(pptEntryTime(clip, 0)).toBe(0);
    expect(pptEntryTime(clip, 1)).toBe(0.8);
  });

  it('跳过转场窗口、<=0.08s 合并取组尾、丢弃保持段空拍点', () => {
    const clip: ClipCore = {
      ...keyClip(4, [0, 0.55, 1.65, 2.25, 3.35], { kind: 'morph', dur: 0.8 }),
    };
    // keyClip 的值随索引递增；这里要测保持段，改成 x 值序列 100,100,300,300,500。
    const base = clip.instances[0] as ClipInstance;
    base.motion = { base: { x: [0, 0.55, 1.65, 2.25, 3.35].map((t, i) => ({ t, v: [100, 100, 300, 300, 500][i] as number })) } };
    const local = autoClipBeats(clip, 1);
    expect(local).toEqual([1.65, 3.35]);
    // 不发拍点表时 PPT 计划不再隐式自动落拍
    const plan = clipPptPlan(clip, 1);
    expect(plan.entryT).toBe(0.8);
    expect(plan.beats).toEqual([]);
  });

  it('相近关键帧合并为一组，目标取组尾', () => {
    const clip: ClipCore = keyClip(3, [0, 0.05, 0.075, 0.5, 2]);
    expect(autoClipBeats(clip, 0)).toEqual([0.075, 0.5, 2]);
  });

  it('转场窗口内的关键帧不计入拍点', () => {
    const clip: ClipCore = keyClip(3, [0, 0.2, 0.8, 2], { kind: 'crossfade', dur: 0.5 });
    expect(autoClipBeats(clip, 1)).toEqual([0.8, 2]);
  });

  it('实例局部 t=0 的起始关键帧不算拍点（迟到出现的滑入只在目标帧停一次）', () => {
    const clip: ClipCore = {
      id: 'slide-in',
      duration: 4,
      exit: { kind: 'cut' },
      instances: [
        {
          ...cardInstance('late', 300),
          existence: { at: 1.2, dur: 2.8, enter: { dur: 0.42 } },
          motion: {
            base: {
              y: [
                { t: 0, v: 420, ease: 'inOut' },
                { t: 0.42, v: 540 },
              ],
            },
          },
        },
      ],
    };
    expect(autoClipBeats(clip, 0)).toEqual([1.62]);
  });

  it('只有骨姿态变化的拍点也会保留', () => {
    const clip: ClipCore = {
      id: 'bones',
      duration: 3,
      exit: { kind: 'cut' },
      instances: [
        {
          id: 'arm',
          proto: '',
          existence: { at: 0, dur: 3 },
          placement: { x: 200, y: 200, rot: 0, scale: 1 },
          motion: { bones: { upper: [{ t: 0, v: 0 }, { t: 1, v: 45 }] } },
          card: { width: 100, height: 80, radius: 8, fill: '#3d5a80', borderWidth: 1, borderColor: '#fff' },
        },
      ],
    };
    expect(autoClipBeats(clip, 0)).toEqual([1]);
  });

  it('有项目拍点时：贴同一拍的关键帧（即使间隔 >0.08s）合成一次点击，目标取 max(拍点, 组内最后关键帧)', () => {
    const clip = keyClip(3, [0, 0.47, 0.56]);
    // 没贴拍点：自动落拍按 0.08s 聚类（0.47 与 0.56 差 0.09 → 两次落点）
    expect(autoClipBeats(clip, 0)).toEqual([0.47, 0.56]);
    // 拍点表没有拍点时 PPT 计划就是 0 拍
    expect(clipPptPlan(clip, 0).beats).toEqual([]);
    // 拍点 0.5：0.47（早 0.03）与 0.56（晚 0.06）都归到这一拍，合并成 0.56 一次点击
    expect(clipPptPlan(clip, 0, [0.5]).beats).toEqual([0.56]);
  });

  it('有项目拍点时：关键帧略早于拍点则点击停到拍点上；没有关键帧的拍点不产生空拍', () => {
    const before = keyClip(3, [0, 0.47]);
    expect(autoClipBeats(before, 0)).toEqual([0.47]);
    expect(clipPptPlan(before, 0, [0.5]).beats).toEqual([0.5]);

    const onlyOne = keyClip(3, [0, 1]);
    expect(clipPptPlan(onlyOne, 0, [0.5, 1, 1.5, 2.2]).beats).toEqual([1]);
  });

  it('有项目拍点时：并到拍点后视觉状态没变化仍丢弃（不产生空点击）', () => {
    const clip = keyClip(3, [0, 0.5]);
    (clip.instances[0] as ClipInstance).motion = { base: { x: [{ t: 0, v: 100 }, { t: 0.5, v: 100 }] } };
    expect(autoClipBeats(clip, 0)).toEqual([]);
    expect(clipPptPlan(clip, 0, [0.5]).beats).toEqual([]);
  });

  it('PPT 计划只认项目拍点表：不传拍点或传空数组都是 0 拍；自动落拍需显式调用 autoClipBeats', () => {
    const clip = keyClip(3, [0, 0.98]);
    // 不传拍点表 / 显式空数组 → 0 拍（不再隐式按关键帧补拍）
    expect(clipPptPlan(clip, 0)).toEqual({ entryT: 0, beats: [] });
    expect(clipPptPlan(clip, 0, [])).toEqual({ entryT: 0, beats: [] });
    // 显式自动落拍工具能算出关键帧落点
    expect(autoClipBeats(clip, 0)).toEqual([0.98]);
    // 只认显式拍点：拍点 1 之外的关键帧 0.4 不再额外生成拍点
    expect(clipPptPlan(keyClip(3, [0, 0.4, 1, 2]), 0, [1]).beats).toEqual([1]);
  });

  it('filmPptPlans：项目拍点表存在但某 clip 没有拍点时该页 0 拍；项目没有拍点表时整部片都是 0 拍', () => {
    const a = keyClip(2, [0, 1]);
    const b = keyClip(3, [0, 0.6]);
    const plans = filmPptPlans([a, b], { beats: { beats: [{ at: 1 }] } });
    expect(plans).toEqual([
      { entryT: 0, beats: [1] },
      { entryT: 0, beats: [] },
    ]);
    // 项目没有 beats 字段：不再隐式自动落拍，全片计划都是 0 拍
    expect(filmPptPlans([a, b])).toEqual([
      { entryT: 0, beats: [] },
      { entryT: 0, beats: [] },
    ]);
    // 需要拍点时由显式自动落拍算出候选，再写进 project.beats
    expect(autoClipBeats(b, 1)).toEqual([0.6]);
  });

  it('filmPptPlans：项目级全局拍点换算到各 clip 局部秒后再分组', () => {
    const a = keyClip(2, [0, 1]); // 全局起点 0
    const b = keyClip(3, [0, 2.17]); // 全局起点 2 → 关键帧在全局 4.17
    const plans = filmPptPlans([a, b], { beats: { beats: [{ at: 0.97 }, { at: 4.2 }] } });
    expect(plans).toEqual([
      { entryT: 0, beats: [1] },
      { entryT: 0, beats: [2.2] },
    ]);
  });

  it('循环拍点：产出 [循环拍点, 同页下一拍 / 片尾] 区间；起止点强制作为点击停点（无视觉变化也保留）', () => {
    const clip = keyClip(4, [0, 1, 3]);
    expect(autoClipBeats(clip, 0)).toEqual([1, 3]);
    expect(clipPptPlan(clip, 0)).toEqual({ entryT: 0, beats: [] });
    // 循环拍点 1 → 下一拍 2；2 即使视觉无变化也保留为停点；3 拍点照常保留
    expect(clipPptPlan(clip, 0, [1, 2, 3], [1])).toEqual({
      entryT: 0,
      beats: [1, 2, 3],
      loops: [{ start: 1, end: 2 }],
    });
    // 没有后续拍点 → 循环到片尾（片尾作为循环终点保留）
    const toEnd = keyClip(4, [0, 1]);
    expect(clipPptPlan(toEnd, 0, [1], [1])).toEqual({
      entryT: 0,
      beats: [1, 4],
      loops: [{ start: 1, end: 4 }],
    });
  });

  it('循环拍点落在入口转场窗口内：区间起点夹到 entryT；起点等于 entryT 时从页入口即开始循环', () => {
    const clip = keyClip(4, [0, 1.5], { kind: 'morph', dur: 0.8 });
    const plan = clipPptPlan(clip, 1, [0.5, 1.5], [0.5]);
    expect(plan.entryT).toBe(0.8);
    expect(plan.loops).toEqual([{ start: 0.8, end: 1.5 }]);
    expect(plan.beats).toEqual([1.5]);

    const atEntry = keyClip(3, [0, 2], { kind: 'morph', dur: 0.8 });
    const entryPlan = clipPptPlan(atEntry, 1, [0.5, 2], [0.5]);
    // 循环 0.5→2 起点被夹到 entryT=0.8；片尾 2 是循环终点，需保留为停点
    expect(entryPlan).toEqual({ entryT: 0.8, beats: [2], loops: [{ start: 0.8, end: 2 }] });
  });

  it('filmPptPlans：项目级循环拍点按各 clip 换算成局部秒并切到本页 loops', () => {
    const a = keyClip(2, [0, 1]); // 全局 0–2
    const b = keyClip(3, [0, 1.5]); // 全局 2–5
    const plans = filmPptPlans([a, b], {
      beats: {
        beats: [
          { at: 1 }, // clip a：普通拍点
          { at: 2.5, loop: true }, // clip b 局部 0.5 循环拍点
          { at: 3.5 }, // clip b 局部 1.5 下一拍 → 循环终点
        ],
      },
    });
    expect(plans[0]).toEqual({ entryT: 0, beats: [1] });
    expect(plans[1]).toEqual({
      entryT: 0,
      beats: [0.5, 1.5],
      loops: [{ start: 0.5, end: 1.5 }],
    });
  });
});