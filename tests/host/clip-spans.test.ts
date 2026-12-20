// 全片跨度共享纯函数：累计起点 / 总时长 / 缺 meta 兜底 / 转场透传。
import { describe, expect, it } from 'vitest';
import type { CoreTransition } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import { clipSpansOf } from '../../host/clip/clip-spans.ts';

const project = {
  clips: [
    { file: 'clips/a.json', clip: 'c1' },
    { file: 'clips/b.json', clip: 'c2' },
    { file: 'clips/c.json', clip: 'c3' },
  ],
} as unknown as Project;

const fade: CoreTransition = { kind: 'crossfade', dur: 0.5 };

describe('clipSpansOf', () => {
  it('按 project.clips 顺序累计起点，总时长 = 各段之和', () => {
    const out = clipSpansOf(project, {
      'clips/a.json': { duration: 2 },
      'clips/b.json': { duration: 3.5, transitionIn: fade },
      'clips/c.json': { duration: 1 },
    });
    expect(out.starts).toEqual([0, 2, 5.5]);
    expect(out.total).toBe(6.5);
    expect(out.spans.map((span) => [span.file, span.clipId, span.start, span.duration])).toEqual([
      ['clips/a.json', 'c1', 0, 2],
      ['clips/b.json', 'c2', 2, 3.5],
      ['clips/c.json', 'c3', 5.5, 1],
    ]);
    expect(out.spans[1]?.transition).toEqual(fade);
    expect(out.spans[0]?.transition).toBeUndefined();
  });

  it('meta 缺项（加载中）按 0 秒算，不跳过该段', () => {
    const out = clipSpansOf(project, { 'clips/a.json': { duration: 2 }, 'clips/c.json': { duration: 1 } });
    expect(out.starts).toEqual([0, 2, 2]);
    expect(out.total).toBe(3);
    expect(out.spans).toHaveLength(3);
  });

  it('空项目：无段、总时长 0', () => {
    const empty = { clips: [] } as unknown as Project;
    expect(clipSpansOf(empty, {})).toEqual({ spans: [], starts: [], total: 0 });
  });
});