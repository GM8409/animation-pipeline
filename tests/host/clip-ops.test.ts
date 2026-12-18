// 剪辑区的实例生命周期：加一个实例 = 加一个存在块（默认 2s、画幅居中），id 不撞车；外加工程输出参数（画幅 / fps）。
import { describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/clip-core';
import type { ClipInstance } from '../../contract/schema/clip-core';
import type { FigProto } from '../../contract/schema/fig';
import { ProjectSchema } from '../../contract/schema/project';
import type { Project } from '../../contract/schema/project';
import {
  EmptyMaterialError,
  ProjectEditError,
  addInstanceOf,
  addTextInstance,
  emptyClipOf,
  emptyMaterialReason,
  materialIssueOf,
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

describe('空素材拦截与素材健康状态', () => {
  const blank = (kind = 'proto1'): FigProto => ({
    kind,
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: [],
    parts: [],
  });

  it('0 部件 fig 是空素材：拒绝加入并给空素材警告', () => {
    const proto = blank();
    expect(emptyMaterialReason(proto)).toBe('没有任何部件');
    let caught: unknown;
    try {
      addInstanceOf(emptyClipOf('intro', 6), proto, project(), 0);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(EmptyMaterialError);
    expect((caught as Error).message).toMatch(/空素材警告.*proto1.*没有任何部件.*已拦截加入/);
  });

  it('部件被隐藏 / 层不可见 / 全透明都算空素材', () => {
    const base = cardProto('hidden');
    const layerHidden: FigProto = { ...base, layers: [{ id: 'layer1', name: '图层 1', visible: false }] };
    expect(emptyMaterialReason(layerHidden)).toBe('所有部件都被隐藏');
    expect(() => addInstanceOf(emptyClipOf('intro', 6), layerHidden, project(), 0)).toThrow(EmptyMaterialError);

    const partHidden: FigProto = { ...base, parts: base.parts.map((part) => ({ ...part, visible: false })) };
    expect(emptyMaterialReason(partHidden)).toBe('所有部件都被隐藏');

    const faded: FigProto = { ...base, parts: base.parts.map((part) => ({ ...part, alpha: 0 })) };
    expect(emptyMaterialReason(faded)).toBe('所有部件都完全透明');

    const layerFaded: FigProto = { ...base, layers: [{ id: 'layer1', name: '图层 1', opacity: 0 }] };
    expect(emptyMaterialReason(layerFaded)).toBe('所有部件都完全透明');
  });

  it('正常素材不算空，照常加入', () => {
    expect(emptyMaterialReason(cardProto())).toBeNull();
    const next = addInstanceOf(emptyClipOf('intro', 6), cardProto(), project(), 0);
    expect(next.instances).toHaveLength(1);
  });

  it('已有实例：找不到原型 = 素材丢失；空素材 = 空素材；固有实例不算', () => {
    const ghost: ClipInstance = {
      id: 'ghost',
      proto: 'deleted-proto',
      existence: { at: 0, dur: 2 },
      placement: { x: 960, y: 540, rot: 0, scale: 1 },
    };
    const miss = materialIssueOf(ghost, undefined);
    expect(miss).toMatchObject({ kind: 'missing', label: '素材丢失' });
    expect(miss?.detail).toMatch(/找不到原型「deleted-proto」/);

    const emptyInstance: ClipInstance = { ...ghost, id: 'proto1', proto: 'proto1' };
    const emptyIssue = materialIssueOf(emptyInstance, blank());
    expect(emptyIssue).toMatchObject({ kind: 'empty', label: '空素材' });
    expect(emptyIssue?.detail).toMatch(/没有任何部件/);

    const normal = materialIssueOf({ ...ghost, proto: 'card' }, cardProto());
    expect(normal).toBeNull();

    const textInstance = addTextInstance(emptyClipOf('intro', 6), project(), 0).instances[0]!;
    expect(materialIssueOf(textInstance, undefined)).toBeNull();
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