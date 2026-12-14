// 加段 / 删段：id 顺延、空段能过 schema、登记表增删、"至少留一段"
//
// 这一层全是纯函数，价值在两条：新段必须**本身就合法**（含取景块，否则工程一存就打不开），
// 以及删到只剩一段时必须停手（否则工程还在、片子没了）。
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip.ts';
import type { Project } from '../../contract/schema/project.ts';
import { ClipSchema, ProjectSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { appendSegment, dropSegment, makeSegment, nextSegmentId, segmentFile, startOf } from '../../host/app/patch-segment.ts';

const clipOf = (id: string, duration = 2): Clip => makeSegment(id, { w: 1920, h: 1080 }, duration);

const projectOf = (ids: readonly string[]): Project => ({
  version: 1,
  id: 'p',
  title: 't',
  clips: ids.map((id) => ({ clip: id, file: segmentFile(id) })),
  output: { w: 1920, h: 1080 },
  framing: { aspect: 16 / 9, lock: true },
  prototypes: [],
});

describe('nextSegmentId', () => {
  it('没有 seg 号时从 seg1 开始', () => {
    expect(nextSegmentId([clipOf('intro'), clipOf('body')])).toBe('seg1');
  });

  it('取已有最大值 +1（不是数量 +1：删过段之后数量会骗人）', () => {
    expect(nextSegmentId([clipOf('intro'), clipOf('seg3')])).toBe('seg4');
  });

  it('避开撞名：seg1 被占着时顺延', () => {
    expect(nextSegmentId([clipOf('seg1'), clipOf('seg2')])).toBe('seg3');
  });
});

describe('makeSegment', () => {
  it('新段本身就是合法 clip（有取景块、cut 出口、空 behaviors）', () => {
    const checked = validate(ClipSchema, makeSegment('seg1', { w: 1920, h: 1080 }), 'clips/seg1.json');
    expect(checked.ok).toBe(true);
  });

  it('取景块是满画幅：中心在原点、宽高等于出画尺寸', () => {
    const clip = makeSegment('seg1', { w: 1920, h: 1080 });
    const cam = clip.channels[0] as Extract<Clip['channels'][number], { channel: 'cam' }>;
    expect(cam.blocks[0]?.rect).toEqual({ x: -960, y: -540, w: 1920, h: 1080 });
  });
});

describe('appendSegment / dropSegment', () => {
  it('追加在末尾，顺序即播放顺序', () => {
    const project = appendSegment(projectOf(['intro', 'body']), 'seg1');
    expect(project.clips.map((entry) => entry.clip)).toEqual(['intro', 'body', 'seg1']);
    expect(validate(ProjectSchema, project, 'project.json').ok).toBe(true);
  });

  it('摘掉中间那段，其余顺序不变', () => {
    const project = dropSegment(projectOf(['intro', 'body', 'outro']), 'body');
    expect(project.clips.map((entry) => entry.clip)).toEqual(['intro', 'outro']);
  });

  it('只剩一段时拒删（工程还在，片子没了）', () => {
    expect(() => dropSegment(projectOf(['intro']), 'intro')).toThrow(/至少得留一段/);
  });

  it('删不存在的段：报错而不是静默什么都不做', () => {
    expect(() => dropSegment(projectOf(['intro', 'body']), 'nope')).toThrow(/没有这一段/);
  });
});

describe('startOf', () => {
  it('前面各段时长累加（点段名跳过去用的就是它）', () => {
    const clips = [clipOf('intro', 3), clipOf('body', 2.5), clipOf('outro', 1)];
    expect(startOf(clips, 'intro')).toBe(0);
    expect(startOf(clips, 'body')).toBe(3);
    expect(startOf(clips, 'outro')).toBe(5.5);
  });

  it('不在表里返回 0（调用方不该拿到 NaN 再拼进 URL）', () => {
    expect(startOf([clipOf('intro')], 'nope')).toBe(0);
  });
});