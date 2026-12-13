// 创建多边形的点吸附：候选只取有显式点集的几何实例；最近点按骨局部容差。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype.ts';
import { nearestSnap, snapPointsOf } from '../../host/paint/canvas/paint-snap.ts';

const proto = PrototypeSchema.parse({
  kind: 'card',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
  parts: [
    {
      id: 'shape',
      box: { x: 0, y: 0, w: 20, h: 10 },
      paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 10]], faces: [{ loop: [0, 1, 2] }] },
    },
    { id: 'box', box: { x: 30, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } },
  ],
});
if (proto.engine !== 'fig') throw new Error('夹具应该是一份 fig 原型');

describe('创建多边形的点吸附', () => {
  it('只收显式点集的几何实例，紧凑 box 矩形不参与', () => {
    expect(snapPointsOf(proto)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
    ]);
  });

  it('按容差取最近点；容差外不吸', () => {
    const candidates = snapPointsOf(proto);
    expect(nearestSnap(candidates, { x: 19, y: 1 }, 2)).toEqual({ x: 20, y: 0 });
    expect(nearestSnap(candidates, { x: 50, y: 50 }, 2)).toBeNull();
  });

  it('同距离取后出现的候选，与 draw 的 <= 扫描一致', () => {
    const candidates = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
    ];
    expect(nearestSnap(candidates, { x: 1, y: 0 }, 2)).toEqual({ x: 2, y: 0 });
  });
});
