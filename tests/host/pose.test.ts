// B7e · 拖骨写姿态：覆盖当前时刻就改那块，没有就在此刻新建一块
//
// 三条都断在 patch 层：几何上没有"两根骨同刻争一个姿态"这种合法状态，
// 与其让画布在拖动中算出个好看的中间态、落盘时才被 schema 拒，不如一开始就拒。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { EditError, setPose } from '../../host/app/patch';

const clipOf = (behaviors: unknown[]): Clip =>
  ClipSchema.parse({
    id: 'c',
    duration: 3,
    entry: [],
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  });

const appear = { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.3, params: { proto: 'arm', x: 0, y: 0 } };

describe('setPose：拖一次的落盘结果', () => {
  it('没覆盖块 → 新建一块，bid 顺延，deg 规范化到 (-180,180]', () => {
    const clip = clipOf([appear]);
    const next = setPose(clip, { instance: 'A', bone: 'fore', deg: 270, at: 1.2 });
    const added = next.behaviors.find((behavior) => behavior.action === 'pose:fore');
    expect(added?.bid).toBe('b2');
    expect(added?.at).toBe(1.2);
    expect(added?.dur).toBe(0.3);
    expect(added?.params).toEqual({ deg: -90 });
  });

  it('已有块覆盖当前时刻 → 改那块的 deg，不新增', () => {
    const clip = clipOf([
      appear,
      { bid: 'b2', id: 'A', action: 'pose:fore', at: 0.6, dur: 0.8, params: { deg: -45 } },
    ]);
    const next = setPose(clip, { instance: 'A', bone: 'fore', deg: 30, at: 1.0 });
    expect(next.behaviors).toHaveLength(2);
    expect(next.behaviors.find((behavior) => behavior.bid === 'b2')?.params).toEqual({ deg: 30 });
  });

  it('新建块真的压住下一块 → EditError（首尾相接不算冲突，重叠才算）', () => {
    const clip = clipOf([
      appear,
      { bid: 'b2', id: 'A', action: 'pose:fore', at: 1.5, dur: 0.8, params: { deg: 0 } },
    ]);
    // 冲突由 runtime 的 assertNoConflicts 判（它抛 ConflictError，B3c 起就是这条口径）
    expect(() => setPose(clip, { instance: 'A', bone: 'fore', deg: 20, at: 1.2, dur: 0.5 })).toThrow(/同刻/);
    // 恰好在 1.5 结束 = 首尾相接，不冲突
    expect(setPose(clip, { instance: 'A', bone: 'fore', deg: 20, at: 1.2, dur: 0.3 }).behaviors).toHaveLength(3);
  });

  it('两段同时生效 → 直接拒，并指出是哪几块', () => {
    const clip = clipOf([
      appear,
      { bid: 'b2', id: 'A', action: 'pose:fore', at: 0.5, dur: 1.0, params: { deg: 0 } },
    ]);
    // 手工做出重叠：把第二块塞进去（schema 允许，冲突留给 setPose 判）
    const overlapped = { ...clip, behaviors: [...clip.behaviors, { ...clip.behaviors[1]!, bid: 'b3', params: { deg: 10 } }] };
    expect(() => setPose(overlapped, { instance: 'A', bone: 'fore', deg: 20, at: 1.0 })).toThrow(/同时生效/);
  });

  it('角度不是有限数 → 拒', () => {
    const clip = clipOf([appear]);
    expect(() => setPose(clip, { instance: 'A', bone: 'fore', deg: Number.NaN, at: 1 })).toThrow(EditError);
  });

  it('别的实例的同名骨不受影响（骨名只在素材内唯一）', () => {
    const clip = clipOf([
      appear,
      { bid: 'b2', id: 'B', action: 'appear', at: 0, dur: 0.3, params: { proto: 'arm', x: 400, y: 0 } },
      { bid: 'b3', id: 'B', action: 'pose:fore', at: 0.6, dur: 0.8, params: { deg: 10 } },
    ]);
    const next = setPose(clip, { instance: 'A', bone: 'fore', deg: 45, at: 1.0 });
    expect(next.behaviors.find((behavior) => behavior.bid === 'b3')?.params).toEqual({ deg: 10 });
    expect(next.behaviors.find((behavior) => behavior.bid === 'b4')?.params).toEqual({ deg: 45 });
  });
});
