import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype';
import { ikChainToTail, poseAfterLocalDrag, poseAngleAt } from '../../runtime/pose';
import { hitSelectedBone, ikChainForDrag, screenSticksOf } from '../../host/clip/clip-bones';

function chainProto(boneCount: number) {
  const bones = Array.from({ length: boneCount }, (_, i) => ({
    id: i === 0 ? 'root' : `b${i + 1}`,
    parent: i === 0 ? null : i === 1 ? 'root' : `b${i}`,
    x: i === 0 ? 0 : 60,
    y: 0,
    ang: 0,
    len: 60,
  }));
  return PrototypeSchema.parse({
    kind: 'chain',
    engine: 'fig',
    unit: 1,
    bones,
    parts: [{ id: 'box', layer: 'layer1', box: { x: -10, y: -10, w: 200, h: 20 }, paint: { type: 'shape', fill: '#fff' } }],
    layers: [{ id: 'layer1', name: '图层 1' }],
  });
}

const view = { scale: 1, ox: 0, oy: 0 };
const state = { base: { x: 0, y: 0, rot: 0, scale: 1 }, pose: {} };

describe('姿态算法（runtime/pose）与剪辑区骨命中', () => {
  it('拖骨末端关节时 FK 支点是骨起点，不是鼠标下的末端', () => {
    const proto = chainProto(3);
    const sticks = screenSticksOf(proto, state, view);
    const target = sticks[1]!;
    const hit = hitSelectedBone(proto, state, { x: target.b.x, y: target.b.y }, view);
    expect(hit).not.toBeNull();
    expect(hit!.bone).toBe('b2');
    expect(hit!.kind).toBe('joint');
    expect(hit!.pivot.x).toBeCloseTo(target.a.x, 6);
    expect(hit!.pivot.y).toBeCloseTo(target.a.y, 6);
    expect(Math.hypot(hit!.pivot.x - target.b.x, hit!.pivot.y - target.b.y)).toBeGreaterThan(1);
  });

  it('自动 IK 只在真正链尾关节成链；中间骨不把前缀误当 IK 链', () => {
    const proto = chainProto(3);
    expect(ikChainForDrag(proto, 'b3', true)).toEqual(['root', 'b2', 'b3']);
    expect(ikChainForDrag(proto, 'b2', true)).toEqual([]);
    expect(ikChainForDrag(proto, 'b3', false)).toEqual([]);
    expect(ikChainToTail(proto, 'b3')).toEqual(['root', 'b2', 'b3']);
    expect(ikChainToTail(proto, 'b2')).toEqual([]);
  });

  it('有非零长子骨时不算链尾（自动成链返回空）', () => {
    const proto = PrototypeSchema.parse({
      kind: 'branch',
      engine: 'fig',
      unit: 1,
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 50 },
        { id: 'a', parent: 'root', x: 50, y: 0, ang: 0, len: 50 },
        { id: 'b', parent: 'root', x: 0, y: 50, ang: 90, len: 50 },
        { id: 'c', parent: 'a', x: 50, y: 0, ang: 0, len: 50 },
      ],
      parts: [],
      layers: [{ id: 'layer1', name: '图层 1' }],
    });
    expect(ikChainToTail(proto, 'c')).toEqual(['a', 'c']);
    expect(ikChainToTail(proto, 'a')).toEqual([]);
  });

  it('FK 在局部坐标里跟鼠标：支点固定，指针转到哪骨就转到哪', () => {
    const pivot = { x: 10, y: 20 };
    const from = { x: 110, y: 20 };
    const to = { x: 10, y: 120 };
    const next = poseAfterLocalDrag(15, pivot, from, to);
    // 起始世界角 0°、指针新方向 90°，增量 = 15 + 90 = 105°
    expect(next).toBeCloseTo(105, 4);
    expect(poseAngleAt(pivot, to)).toBeCloseTo(90, 4);
  });
});