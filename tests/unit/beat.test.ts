// 项目级节拍纯函数 + Project.beats 编辑补丁：生成网格、局部换算、最近拍点、边界吸附目标、增删拖与校验。
import { describe, expect, it } from 'vitest';
import { ProjectSchema } from '../../contract/schema/project.ts';
import type { Project } from '../../contract/schema/project.ts';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import {
  beatBoundaryTargets,
  beatLoopRanges,
  beatLoopStep,
  beatLoopTimeAt,
  beatTimesByClip,
  beatTimesInClip,
  beatTimesOf,
  generateBeatGrid,
  loopBeatTimesOf,
  nearestBeat,
  nextBeatTarget,
  normalizeBeatMap,
  snapTimeToBeat,
} from '../../runtime/beat.ts';
import {
  BPM_MAX,
  autoFillBeatTimesForClip,
  patchProjectAddBeat,
  patchProjectAutoFillClipBeats,
  patchProjectBeatMap,
  patchProjectBpm,
  patchProjectClearBeats,
  patchProjectGenerateBeats,
  patchProjectMoveBeat,
  patchProjectRemoveBeat,
  patchProjectSetBeatLoop,
} from '../../host/clip/beat-ops.ts';
import { ProjectEditError } from '../../host/clip/clip-ops.ts';

const projectOf = (extra: Record<string, unknown> = {}): Project =>
  ProjectSchema.parse({
    version: 1,
    id: 'p',
    title: '测试片',
    clips: [],
    output: { w: 1920, h: 1080 },
    framing: { aspect: 16 / 9, lock: true },
    prototypes: [],
    ...extra,
  });

describe('runtime/beat · 纯函数', () => {
  it('normalizeBeatMap 排序、按 4 位小数去重并保留 intent/note/loop；beatTimesOf / loopBeatTimesOf 取升序时刻', () => {
    const map = normalizeBeatMap({
      beats: [
        { at: 1.234556, note: '后' },
        { at: 0.5, intent: 'gap', loop: true },
        { at: 1.234551, note: '重复时刻保留先出现的' },
      ],
    });
    expect(map.beats).toEqual([
      { at: 0.5, intent: 'gap', loop: true },
      { at: 1.2346, note: '后' },
    ]);
    expect(beatTimesOf(map)).toEqual([0.5, 1.2346]);
    expect(beatTimesOf(null)).toEqual([]);
    expect(loopBeatTimesOf(map)).toEqual([0.5]);
    expect(loopBeatTimesOf(null)).toEqual([]);
  });

  it('generateBeatGrid：从 0s 起等间隔，片尾整点不生成；BPM 非正拒绝', () => {
    expect(generateBeatGrid(120, 2.5).map((beat) => beat.at)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(generateBeatGrid(60, 2).map((beat) => beat.at)).toEqual([0, 1]);
    expect(generateBeatGrid(120, 0)).toEqual([]);
    expect(() => generateBeatGrid(0, 3)).toThrow(/BPM 必须是正数/);
  });

  it('beatTimesInClip / beatTimesByClip：全局秒换算成 clip 局部绝对秒（含两端、去重）', () => {
    const global = [0, 1, 2, 2.05, 3.5, 5.2];
    expect(beatTimesInClip(global, 0, 2)).toEqual([0, 1, 2]);
    expect(beatTimesInClip(global, 2, 3)).toEqual([0, 0.05, 1.5]);
    expect(beatTimesByClip([{ start: 0, duration: 2 }, { start: 2, duration: 3 }, { start: 5, duration: 1 }], global)).toEqual([
      [0, 1, 2],
      [0, 0.05, 1.5],
      [0.2],
    ]);
  });

  it('nearestBeat / snapTimeToBeat：最近拍点、等距取更早、按容差决定是否吸上', () => {
    const near = nearestBeat(1.02, [0.5, 1, 1.5]);
    expect(near?.beat).toBe(1);
    expect(near?.delta).toBeCloseTo(0.02, 9);
    const tie = nearestBeat(1.25, [1, 1.5]);
    expect(tie?.beat).toBe(1);
    expect(tie?.delta).toBeCloseTo(0.25, 9);
    expect(nearestBeat(1, [])).toBeNull();
    expect(snapTimeToBeat(1.05, [1], 0.06)).toBe(1);
    expect(snapTimeToBeat(1.07, [1], 0.06)).toBeNull();
    expect(snapTimeToBeat(1.06, [1], 0.06)).toBe(1);
  });

  it('nextBeatTarget：取当前之后第一个拍点；后面没了落到末尾；已在末尾回到 0 从第一个拍点开始', () => {
    const beats = [0, 1.2, 2.4];
    expect(nextBeatTarget(0, beats, 5)).toBe(1.2);
    expect(nextBeatTarget(1.2, beats, 5)).toBe(2.4);
    expect(nextBeatTarget(1.20005, beats, 5)).toBe(2.4);
    expect(nextBeatTarget(2.4, beats, 5)).toBe(5); // 后面没拍点 → 播到 limit
    expect(nextBeatTarget(3, beats, 5)).toBe(5);
    expect(nextBeatTarget(5, beats, 5)).toBe(1.2); // 末尾重播：从 0 起的第一个拍点
    expect(nextBeatTarget(0, [0], 5)).toBe(5); // 只有 0s 拍点：不原地停，播到末尾
    expect(nextBeatTarget(0.5, [], 5)).toBe(5); // 没拍点：播到末尾
    expect(nextBeatTarget(0, beats, 0)).toBeNull();
  });

  it('beatBoundaryTargets：每段起点 / 终点 + 入口转场结束点，去重升序', () => {
    expect(
      beatBoundaryTargets([
        { start: 0, duration: 2 },
        { start: 2, duration: 3, transitionDur: 0.5 },
        { start: 5, duration: 0, transitionDur: 0 },
      ]),
    ).toEqual([0, 2, 2.5, 5]);
  });

  it('beatLoopRanges：循环拍点 → 同片段下一拍；没有下一拍则到片段末尾；不跨 clip；片段末尾的循环拍点忽略', () => {
    // 单段：循环点 1 → 下一拍 2；循环点 4 后面没拍点 → 片尾 6
    expect(beatLoopRanges(6, [0.5, 1, 2, 4], [1, 4])).toEqual([
      { start: 1, end: 2 },
      { start: 4, end: 6 },
    ]);
    // 两段边界在 3：循环点 1 不跨到第二段；循环点 3 落在第二段起点（全局秒口径）→ 到第二段下一拍 4
    expect(beatLoopRanges(6, [0.5, 1, 2.5, 4, 5], [1, 3], [3, 6])).toEqual([
      { start: 1, end: 2.5 },
      { start: 3, end: 4 },
    ]);
    // 同一函数按片段内局部秒调用（duration=3）时，3s 已在片段末尾 → 忽略
    expect(beatLoopRanges(3, [0.5, 1, 2.5], [3], [])).toEqual([]);
    // 循环点 4.5 在最后一段内没有后续拍点 → 到片尾 6
    expect(beatLoopRanges(6, [0.5, 1, 2.5, 4], [4.5], [3, 6])).toEqual([{ start: 4.5, end: 6 }]);
    expect(beatLoopRanges(0, [1], [1])).toEqual([]);
  });

  it('beatLoopTimeAt：累计时间在 [start, end) 内回绕，非法输入回落起点', () => {
    const range = { start: 0.8, end: 3 };
    expect(beatLoopTimeAt(range, 0)).toBeCloseTo(0.8, 6);
    expect(beatLoopTimeAt(range, 1)).toBeCloseTo(1.8, 6);
    expect(beatLoopTimeAt(range, 2.2)).toBeCloseTo(0.8, 6);
    expect(beatLoopTimeAt(range, 2.6)).toBeCloseTo(1.2, 6);
    expect(beatLoopTimeAt(range, -1)).toBeCloseTo(0.8, 6);
    expect(beatLoopTimeAt(range, Number.NaN)).toBeCloseTo(0.8, 6);
  });

  it('beatLoopStep：普通播放跨过循环终点回绕；区间外透传；逐拍不调用它即可跳出', () => {
    const ranges = [{ start: 1, end: 2 }];
    expect(beatLoopStep(ranges, 1.9, 2.1)).toBeCloseTo(1.1, 6);
    expect(beatLoopStep(ranges, 0.9, 2.2)).toBeCloseTo(1.2, 6);
    expect(beatLoopStep(ranges, 2.1, 2.2)).toBe(2.2);
    expect(beatLoopStep(ranges, 0.2, 0.8)).toBe(0.8);
    expect(beatLoopStep([], 1, 1.1)).toBe(1.1);
  });
});

describe('beat-ops · Project.beats 编辑补丁', () => {
  it('patchProjectBpm：改 BPM 不重排已有拍点；无 beats 时创建带 bpm 的空表', () => {
    const empty = patchProjectBpm(projectOf(), 128);
    expect(empty.beats).toEqual({ bpm: 128, beats: [] });
    expect(ProjectSchema.safeParse(empty).success).toBe(true);

    const base = projectOf({ beats: { beats: [{ at: 1.2, note: '留' }, { at: 0.4 }] } });
    const next = patchProjectBpm(base, 90);
    expect(next.beats).toEqual({ bpm: 90, beats: [{ at: 0.4 }, { at: 1.2, note: '留' }] });
    expect(() => patchProjectBpm(base, 0)).toThrow(ProjectEditError);
    expect(() => patchProjectBpm(base, BPM_MAX + 1)).toThrow(/BPM 需在/);
  });

  it('patchProjectGenerateBeats：按 BPM 覆盖生成；片长必须 > 0', () => {
    const base = projectOf({ beats: { bpm: 60, beats: [{ at: 0.3, note: '旧' }] } });
    const next = patchProjectGenerateBeats(base, 120, 2.5);
    expect(next.beats).toEqual({ bpm: 120, beats: [0, 0.5, 1, 1.5, 2].map((at) => ({ at })) });
    expect(() => patchProjectGenerateBeats(base, 120, 0)).toThrow(/成片还没有可用时长/);
  });

  it('patchProjectAddBeat：范围内加拍点、四舍五入 4 位、重复时刻拒绝、越界拒绝', () => {
    const base = projectOf();
    const one = patchProjectAddBeat(base, 1.23456, 5);
    expect(one.beats).toEqual({ beats: [{ at: 1.2346 }] });
    expect(() => patchProjectAddBeat(one, 1.23461, 5)).toThrow(/已经有拍点/);
    expect(() => patchProjectAddBeat(one, -0.1, 5)).toThrow(/超出片长/);
    expect(() => patchProjectAddBeat(one, 5.2, 5)).toThrow(/超出片长/);
    expect(patchProjectAddBeat(one, 5, 5).beats?.beats.map((beat) => beat.at)).toEqual([1.2346, 5]);
  });

  it('patchProjectMoveBeat：改时刻保留 intent / note；撞别的拍点 / 越界拒绝；原地不动返回原对象', () => {
    const base = projectOf({
      beats: { bpm: 100, beats: [{ at: 0.5 }, { at: 1.5, intent: 'contrast', note: '转折' }] },
    });
    const moved = patchProjectMoveBeat(base, 1.5, 2.25, 4);
    expect(moved.beats?.beats).toEqual([{ at: 0.5 }, { at: 2.25, intent: 'contrast', note: '转折' }]);
    expect(patchProjectMoveBeat(base, 1.5, 1.5, 4)).toBe(base);
    expect(() => patchProjectMoveBeat(base, 1.5, 0.5, 4)).toThrow(/已经有拍点/);
    expect(() => patchProjectMoveBeat(base, 1.5, 9, 4)).toThrow(/超出片长/);
    expect(() => patchProjectMoveBeat(base, 2.2, 1, 4)).toThrow(/没有找到/);
  });

  it('patchProjectRemoveBeat / patchProjectClearBeats：保留 bpm；无 bpm 空表后去掉 beats 字段', () => {
    const withBpm = projectOf({ beats: { bpm: 120, beats: [{ at: 0.5 }, { at: 1 }] } });
    const removed = patchProjectRemoveBeat(withBpm, 0.50001);
    expect(removed.beats).toEqual({ bpm: 120, beats: [{ at: 1 }] });
    const cleared = patchProjectClearBeats(withBpm);
    expect(cleared.beats).toEqual({ bpm: 120, beats: [] });

    const noBpm = projectOf({ beats: { beats: [{ at: 0.5 }] } });
    const clearedNoBpm = patchProjectClearBeats(noBpm);
    expect(clearedNoBpm.beats).toBeUndefined();
    expect('beats' in clearedNoBpm).toBe(false);
    expect(() => patchProjectRemoveBeat(noBpm, 2)).toThrow(/没有找到/);
  });

  it('patchProjectBeatMap：整体写入会校验、排序、去重并保留元信息（含 loop）', () => {
    const next = patchProjectBeatMap(projectOf(), {
      bpm: 110,
      beats: [
        { at: 2, intent: 'conclusion', note: '结论' },
        { at: 0.5, loop: true },
        { at: 2, note: '重复丢弃' },
      ],
    });
    expect(next.beats).toEqual({
      bpm: 110,
      beats: [{ at: 0.5, loop: true }, { at: 2, intent: 'conclusion', note: '结论' }],
    });
    expect(() => patchProjectBeatMap(projectOf(), { beats: [{ at: -1 }] })).toThrow(/非负有限时刻/);
    expect(() => patchProjectBeatMap(projectOf(), { bpm: -3, beats: [] })).toThrow(/BPM 需在/);
    expect(() => patchProjectBeatMap(projectOf(), { beats: [{ at: 1, loop: 'yes' as unknown as boolean }] })).toThrow(
      /loop 必须是布尔值/,
    );
  });

  it('patchProjectSetBeatLoop：开启写 loop:true 保留 note；重复设置返回原对象；关闭删字段；未知拍点 / 非布尔拒绝', () => {
    const base = projectOf({ beats: { bpm: 100, beats: [{ at: 0.5 }, { at: 1.5, note: '循环段' }] } });
    const on = patchProjectSetBeatLoop(base, 1.5, true);
    expect(on.beats).toEqual({ bpm: 100, beats: [{ at: 0.5 }, { at: 1.5, note: '循环段', loop: true }] });
    expect(patchProjectSetBeatLoop(on, 1.5, true)).toBe(on);
    const off = patchProjectSetBeatLoop(on, 1.5, false);
    expect(off.beats).toEqual({ bpm: 100, beats: [{ at: 0.5 }, { at: 1.5, note: '循环段' }] });
    expect('loop' in (off.beats?.beats[1] as object)).toBe(false);
    expect(() => patchProjectSetBeatLoop(base, 9, true)).toThrow(/没有找到/);
    expect(() => patchProjectSetBeatLoop(base, 1.5, 'yes' as unknown as boolean)).toThrow(/布尔值/);
  });

  it('自动补拍：按本段关键帧显式落拍并只补缺口（保留已有拍点 / loop / BPM），无缺口返回原对象', () => {
    const clipOf = (
      duration: number,
      keys: readonly number[],
      values: readonly number[],
      transitionIn?: ClipCore['transitionIn'],
    ): ClipCore => ({
      id: 'auto-clip',
      duration,
      exit: { kind: 'cut' },
      ...(transitionIn === undefined ? {} : { transitionIn }),
      instances: [
        {
          id: 'a',
          proto: '',
          existence: { at: 0, dur: duration },
          placement: { x: 100, y: 540, rot: 0, scale: 1 },
          motion: { base: { x: keys.map((t, i) => ({ t, v: values[i] as number })) } },
          card: { width: 100, height: 80, radius: 8, fill: '#3d5a80', borderWidth: 1, borderColor: '#fff' },
        },
      ],
    });
    // 第二段（index=1）入口转场 0.8s 窗口内的关键帧 0.55 不算；保持段 1.65（值不变）丢弃 → 局部 [2.25, 3.35]? 构建 1.65→3.35 有变化
    const clip = clipOf(
      4,
      [0, 0.55, 1.65, 2.25, 3.35],
      [100, 100, 300, 300, 500],
      { kind: 'morph', dur: 0.8 },
    );
    // 入口 0.8 后：1.65(300) 与 2.25(300) 合并/保持段丢弃？1.65 从 entry0.8 状态 100→300 变化，2.25 保持丢弃，3.35→500 变化 → [1.65,3.35]
    expect(autoFillBeatTimesForClip(projectOf({ beats: { bpm: 100, beats: [{ at: 11.65, note: '已有', loop: true }, { at: 12 }] } }), clip, 1, 10)).toEqual([13.35]);

    const base = projectOf({ beats: { bpm: 100, beats: [{ at: 11.65, note: '已有', loop: true }, { at: 12 }] } });
    const patched = patchProjectAutoFillClipBeats(base, clip, 1, 10);
    expect(patched.beats).toEqual({
      bpm: 100,
      beats: [{ at: 11.65, note: '已有', loop: true }, { at: 12 }, { at: 13.35 }],
    });
    // 再点一次已无缺口 → 原对象（changed:false，不重复写盘）
    expect(patchProjectAutoFillClipBeats(patched, clip, 1, 10)).toBe(patched);

    // 距已有拍点 ≤0.08s 视为已有；>0.08s 视为缺口补上
    const near = projectOf({ beats: { beats: [{ at: 11.7 }] } });
    expect(autoFillBeatTimesForClip(near, clip, 1, 10)).toEqual([13.35]);
    const far = projectOf({ beats: { beats: [{ at: 11.8 }] } });
    expect(autoFillBeatTimesForClip(far, clip, 1, 10)).toEqual([11.65, 13.35]);

    // 没有任何关键帧运动的 clip：补不出拍点，原对象返回
    const still = clipOf(2, [0], [100]);
    expect(autoFillBeatTimesForClip(projectOf(), still, 0, 0)).toEqual([]);
    const empty = projectOf();
    expect(patchProjectAutoFillClipBeats(empty, still, 0, 0)).toBe(empty);
    expect(() => autoFillBeatTimesForClip(empty, clip, 1, -1)).toThrow(/片段起点/);
  });
});