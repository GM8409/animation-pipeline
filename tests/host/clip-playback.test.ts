// 剪辑区播放 / 逐拍 / 循环 / 时间推进纯函数：锁住 ClipShell 拆分前的行为边界。
import { describe, expect, it } from 'vitest';
import {
  advancePlaybackFrame,
  clipBeatTimelineOf,
  clipStartOf,
  planStepPlay,
} from '../../host/clip/clip-playback.ts';

describe('advancePlaybackFrame', () => {
  it('普通推进：按 dt 前进并继续播放', () => {
    expect(
      advancePlaybackFrame({ current: 0, dt: 0.5, duration: 5, stopAt: null, loopRanges: [] }),
    ).toEqual({ next: 0.5, stopAt: null, playing: true, done: false });
  });

  it('到片尾：停在 duration 并结束播放', () => {
    expect(
      advancePlaybackFrame({ current: 4.8, dt: 0.5, duration: 5, stopAt: null, loopRanges: [] }),
    ).toEqual({ next: 5, stopAt: null, playing: false, done: true });
  });

  it('逐拍目标：抵达即停在目标、清目标并暂停', () => {
    expect(
      advancePlaybackFrame({ current: 1.4, dt: 0.2, duration: 5, stopAt: 1.5, loopRanges: [] }),
    ).toEqual({ next: 1.5, stopAt: null, playing: false, done: true });
  });

  it('逐拍途中绕过循环区间（方便跳出循环）', () => {
    expect(
      advancePlaybackFrame({
        current: 1.9,
        dt: 0.2,
        duration: 5,
        stopAt: 2.5,
        loopRanges: [{ start: 0, end: 2 }],
      }),
    ).toEqual({ next: 2.1, stopAt: 2.5, playing: true, done: false });
  });

  it('普通播放跨过循环区间终点：回绕到区间起点', () => {
    expect(
      advancePlaybackFrame({
        current: 1.5,
        dt: 1,
        duration: 5,
        stopAt: null,
        loopRanges: [{ start: 0, end: 2 }],
      }),
    ).toEqual({ next: 0.5, stopAt: null, playing: true, done: false });
  });

  it('逐拍目标未到但越过片尾：保留目标不动（旧行为）', () => {
    // 旧 tick 只在抵达 stopAt 时清目标；到片尾分支不碰 stopAt。
    expect(
      advancePlaybackFrame({ current: 4.9, dt: 0.2, duration: 5, stopAt: 6, loopRanges: [] }),
    ).toEqual({ next: 5, stopAt: 6, playing: false, done: true });
  });
});

describe('planStepPlay', () => {
  it('无时长 / 无拍点：返回 null（不动）', () => {
    expect(planStepPlay({ current: 0, duration: 0, beats: [1], steppingTarget: null, playing: false })).toBeNull();
    expect(planStepPlay({ current: 0, duration: 5, beats: [], steppingTarget: null, playing: false })).toBeNull();
  });

  it('未播放：定位下一拍并启动播放', () => {
    expect(planStepPlay({ current: 0, duration: 5, beats: [1, 2], steppingTarget: null, playing: false })).toEqual({
      stopAt: 1,
      playing: true,
    });
  });

  it('已播放：只设下一拍目标，不改播放态', () => {
    expect(planStepPlay({ current: 0.5, duration: 5, beats: [1, 2], steppingTarget: null, playing: true })).toEqual({
      stopAt: 1,
    });
  });

  it('已在片尾：从 0 重来并落到第一拍', () => {
    expect(planStepPlay({ current: 5, duration: 5, beats: [1, 2], steppingTarget: null, playing: false })).toEqual({
      seekTo: 0,
      stopAt: 1,
      playing: true,
    });
  });

  it('逐拍途中再按 = 跳拍到当前目标，继续播向再下一拍', () => {
    expect(
      planStepPlay({ current: 0.5, duration: 5, beats: [1, 2], steppingTarget: 1, playing: true }),
    ).toEqual({ seekTo: 1, stopAt: 2 });
  });

  it('逐拍途中暂停态再按：跳拍但不自动恢复播放（旧行为）', () => {
    expect(
      planStepPlay({ current: 0.5, duration: 5, beats: [1, 2], steppingTarget: 1, playing: false }),
    ).toEqual({ seekTo: 1, stopAt: 2 });
  });

  it('逐拍目标是片尾：回到 0 并重新落到第一拍', () => {
    expect(
      planStepPlay({ current: 4, duration: 5, beats: [1, 2], steppingTarget: 5, playing: true }),
    ).toEqual({ seekTo: 0, stopAt: 1 });
  });

  it('后面没有拍点：落到片段 / 全片末尾', () => {
    expect(
      planStepPlay({ current: 1.5, duration: 5, beats: [1], steppingTarget: null, playing: true }),
    ).toEqual({ stopAt: 5 });
  });
});

describe('clipStartOf', () => {
  const projectClips = [{ file: 'clips/a.json' }, { file: 'clips/b.json' }, { file: 'clips/c.json' }];

  it('按各段实际时长累计起点', () => {
    const filmClips = [{ duration: 2 }, { duration: 3.5 }, { duration: 1 }];
    expect(clipStartOf(filmClips, projectClips, 'clips/a.json')).toBe(0);
    expect(clipStartOf(filmClips, projectClips, 'clips/b.json')).toBe(2);
    expect(clipStartOf(filmClips, projectClips, 'clips/c.json')).toBe(5.5);
  });

  it('全片未加载 / 文件为空 / 未知文件：回退 0', () => {
    expect(clipStartOf(null, projectClips, 'clips/b.json')).toBe(0);
    expect(clipStartOf([{ duration: 2 }], projectClips, null)).toBe(0);
    expect(clipStartOf([{ duration: 2 }], projectClips, 'clips/none.json')).toBe(0);
  });

  it('中间段缺时长按 0 计，不跳过后面的段', () => {
    const filmClips = [{ duration: 2 }, undefined, { duration: 1 }] as unknown as { duration: number }[];
    expect(clipStartOf(filmClips, projectClips, 'clips/c.json')).toBe(2);
  });
});

describe('clipBeatTimelineOf', () => {
  it('file 为空：三份都空', () => {
    expect(
      clipBeatTimelineOf({ file: null, duration: 5, clipStart: 0, filmBeats: [1], filmLoopStarts: [1] }),
    ).toEqual({ beatTimes: [], loopStarts: [], loopRanges: [] });
  });

  it('按片段起点换算局部拍点，并只保留片段内循环拍点', () => {
    const out = clipBeatTimelineOf({
      file: 'clips/b.json',
      duration: 3,
      clipStart: 2,
      filmBeats: [1, 2.5, 4, 5, 6],
      filmLoopStarts: [2.5, 5, 6],
    });
    expect(out.beatTimes).toEqual([0.5, 2, 3]);
    // 片段末尾（局部 3s）属于下一段，不重复算进本段
    expect(out.loopStarts).toEqual([0.5]);
    expect(out.loopRanges).toEqual([{ start: 0.5, end: 2 }]);
  });

  it('时长为 0：保留旧边界（拍点可能在起点落一拍，但不生成循环拍点 / 区间）', () => {
    const out = clipBeatTimelineOf({
      file: 'clips/a.json',
      duration: 0,
      clipStart: 2,
      filmBeats: [2],
      filmLoopStarts: [2],
    });
    expect(out).toEqual({ beatTimes: [0], loopStarts: [], loopRanges: [] });
  });
});