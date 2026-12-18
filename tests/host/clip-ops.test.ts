// 剪辑区的实例生命周期：加一个实例 = 加一个存在块（默认 2s、画幅居中），id 不撞车；外加工程输出参数（画幅 / fps）。
import { describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/clip-core';
import { ProjectSchema } from '../../contract/schema/project';
import type { Project } from '../../contract/schema/project';
import {
  ProjectEditError,
  addInstanceOf,
  emptyClipOf,
  newClipEntry,
  patchProjectFps,
  patchProjectOutput,
  removeInstance,
  uniqueInstanceId,
} from '../../host/clip/clip-ops';
import { cardProto } from '../support/fixtures';

const project = (clips: Project['clips'] = []): Project => ({
  version: 1 as Project['version'],
  id: 'demo',
  title: '演示',
  clips,
  output: { w: 1920, h: 1080 },
  framing: { aspect: 16 / 9, lock: true },
  prototypes: ['prototypes/card/proto.json'],
});

describe('addInstanceOf · 存在块', () => {
  it('默认 2s，从播放头开始，画幅居中，产物能过 schema', () => {
    const proto = cardProto();
    const clip = emptyClipOf('intro', 6);
    const next = addInstanceOf(clip, proto, project(), 1);
    const instance = next.instances[0]!;
    expect(instance.id).toBe('card');
    expect(instance.existence).toEqual({ at: 1, dur: 2 });
    // 卡面 320×200 → placement = 包围盒中心，画幅 1920×1080 居中
    expect(instance.placement.x).toBe(960);
    expect(instance.placement.y).toBe(540);
    expect(ClipCoreSchema.safeParse(next).success).toBe(true);
  });

  it('播放头贴着片尾：把片段时长往后撑，而不是把块压成看不见的一条', () => {
    const next = addInstanceOf(emptyClipOf('intro', 3), cardProto(), project(), 2.95);
    expect(next.duration).toBeCloseTo(4.95, 6);
    expect(next.instances[0]?.existence).toEqual({ at: 2.95, dur: 2 });
    expect(ClipCoreSchema.safeParse(next).success).toBe(true);
  });

  it('同素材加第二个：id 自动加序号，不覆盖前一个', () => {
    const proto = cardProto();
    const once = addInstanceOf(emptyClipOf('intro', 6), proto, project(), 0);
    const twice = addInstanceOf(once, proto, project(), 3);
    expect(twice.instances.map((instance) => instance.id)).toEqual(['card', 'card-2']);
    expect(uniqueInstanceId(twice, 'card')).toBe('card-3');
  });

  it('删实例只删那一个，不影响别的存在块', () => {
    const proto = cardProto();
    const twice = addInstanceOf(addInstanceOf(emptyClipOf('intro', 6), proto, project(), 0), proto, project(), 3);
    const once = removeInstance(twice, 'card');
    expect(once.instances.map((instance) => instance.id)).toEqual(['card-2']);
    expect(once.duration).toBe(twice.duration);
  });
});

describe('newClipEntry · 片段 id 不撞车', () => {
  it('工程里没有剪辑时给 intro；被占了就 intro-2、intro-3', () => {
    expect(newClipEntry(project())).toEqual({ id: 'intro', file: 'clips/intro.json' });
    expect(newClipEntry(project([{ clip: 'intro', file: 'clips/intro.json' }]))).toEqual({
      id: 'intro-2',
      file: 'clips/intro-2.json',
    });
  });
});

describe('patchProjectOutput / patchProjectFps · 工程输出参数', () => {
  it('改画幅：取整像素、同步 framing.aspect；产物仍过 ProjectSchema', () => {
    const next = patchProjectOutput(project(), 1280.4, 720);
    expect(next.output).toEqual({ w: 1280, h: 720 });
    expect(next.framing.aspect).toBeCloseTo(1280 / 720, 9);
    expect(next.framing.lock).toBe(true);
    expect(ProjectSchema.safeParse(next).success).toBe(true);
  });

  it('画幅 <= 0 或非有限数：拒', () => {
    expect(() => patchProjectOutput(project(), 0, 720)).toThrow(ProjectEditError);
    expect(() => patchProjectOutput(project(), 1280, -1)).toThrow(/大于 0/);
    expect(() => patchProjectOutput(project(), Number.NaN, 720)).toThrow(/有限数/);
  });

  it('改 fps：整数 1–240，其他值拒；写进 project.json 后能过 schema', () => {
    const next = patchProjectFps(project(), 60);
    expect(next.fps).toBe(60);
    expect(ProjectSchema.safeParse(next).success).toBe(true);
    expect(() => patchProjectFps(project(), 0)).toThrow(/1–240/);
    expect(() => patchProjectFps(project(), 241)).toThrow(/1–240/);
    expect(() => patchProjectFps(project(), Number.POSITIVE_INFINITY)).toThrow(/有限数/);
  });
});