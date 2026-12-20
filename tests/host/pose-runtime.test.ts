import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype';
import { ikChainToTail, poseAfterLocalDrag, poseAngleAt, solvePoseTo } from '../../runtime/pose';
import { boneSticksOf } from '../../runtime/bones';
import { boneDragStep, hitSelectedBone, ikChainForDrag, screenSticksOf } from '../../host/clip/clip-bones';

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

  it('IK 拖拽以「上一帧姿态」为起点增量解算（与绘画台一致），避免每次从起始姿态重算导致中段骨跳变', () => {
    const proto = chainProto(6);
    const chain = ['root', 'b2', 'b3', 'b4', 'b5', 'b6'];
    const tipOf = (pose: Readonly<Record<string, number>>) => {
      const stick = boneSticksOf(proto, pose).find((item) => item.id === 'b6');
      return { x: stick!.x2, y: stick!.y2 };
    };
    // 静息尾端 (360, 0)；沿半径 300 的圆弧从 0° 扫到 140°，20 步——链总长 360，目标全程可达
    const targets = Array.from({ length: 20 }, (_, i) => {
      const angle = ((i + 1) / 20) * (140 * Math.PI) / 180;
      return { x: Math.cos(angle) * 300, y: Math.sin(angle) * 300 };
    });
    // 增量（剪辑区修复后的口径）：每步的起点 = 上一帧解算结果
    let pose: Record<string, number> = {};
    let fromStartPose: Record<string, number> = {};
    let worstStep = 0;
    let worstStepFromStart = 0;
    let worstGapWithFromStart = 0;
    for (const target of targets) {
      const step = boneDragStep({
        proto,
        pose,
        mode: 'ik',
        boneId: 'b6',
        chain,
        fk: { p0: 0, pivot: { x: 0, y: 0 }, from: { x: 1, y: 0 } },
        to: target,
      });
      // patch 只含链上骨，且值与新姿态一致
      expect(Object.keys(step.patch).sort()).toEqual([...chain].sort());
      for (const bone of chain) expect(step.patch[bone]).toBe(step.pose[bone]);
      // 单步变化有界（旧 from-start 口径在同一路径上会出现 ±180 / 数百度的跳变）
      for (const bone of chain) worstStep = Math.max(worstStep, Math.abs((step.pose[bone] ?? 0) - (pose[bone] ?? 0)));
      // 对照：每次从起始空姿态重算（旧剪辑区口径）——会出现数百度的整圈跳变
      const fromStart = solvePoseTo(proto, {}, chain, target);
      for (const bone of chain) {
        const raw = (fromStart[bone] ?? 0) - (step.pose[bone] ?? 0);
        worstGapWithFromStart = Math.max(worstGapWithFromStart, Math.abs(((raw + 180) % 360) - 180));
        worstStepFromStart = Math.max(worstStepFromStart, Math.abs((fromStart[bone] ?? 0) - (fromStartPose[bone] ?? 0)));
      }
      fromStartPose = fromStart;
      pose = step.pose;
      // 每一步末端都在目标附近
      const tip = tipOf(pose);
      expect(Math.hypot(tip.x - target.x, tip.y - target.y)).toBeLessThan(8);
    }
    expect(worstStep).toBeLessThan(worstStepFromStart);
    expect(worstStep).toBeLessThan(150);
    expect(worstStepFromStart).toBeGreaterThan(180);
    expect(worstGapWithFromStart).toBeGreaterThan(5);
  });

  it('FK 一步只转被拖的那根骨，其余姿态保持不变', () => {
    const proto = chainProto(3);
    const step = boneDragStep({
      proto,
      pose: { b2: 7, b3: -3 },
      mode: 'fk',
      boneId: 'b2',
      chain: [],
      fk: { p0: 15, pivot: { x: 10, y: 20 }, from: { x: 110, y: 20 } },
      to: { x: 10, y: 120 },
    });
    expect(step.patch).toEqual({ b2: 105 });
    expect(step.pose).toEqual({ b2: 105, b3: -3 });
  });
});