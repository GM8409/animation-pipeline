// B8l · 「加点」工具的命中分流：面内 / 边中点 / 边自由点
import { describe, expect, it } from 'vitest';
import { addHitOf } from '../../host/paint/ops/paint-add.ts';

const square: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20]];
const handles = {
  local: square,
  faces: [{ loop: [0, 1, 2, 3] }],
  edges: [[0, 1], [1, 2], [2, 3], [3, 0]] as [number, number][],
  toLocal: (point: { x: number; y: number }) => point,
};

describe('addHitOf · 面内', () => {
  it('面内命中：返回骨局部落点', () => {
    expect(addHitOf(handles, { x: 10, y: 10 }, 2, 'inside')).toEqual({ kind: 'inside', point: [10, 10] });
  });

  it('面外 / 洞里都不算', () => {
    expect(addHitOf(handles, { x: 30, y: 10 }, 2, 'inside')).toBeNull();
    const holed = { ...handles, faces: [{ loop: [0, 1, 2, 3], holes: [[0, 1, 2, 3]] }] };
    expect(addHitOf(holed, { x: 10, y: 10 }, 2, 'inside')).toBeNull();
  });
});

describe('addHitOf · 边', () => {
  it('中点：靠近边上任意位置都落两端中点', () => {
    const hit = addHitOf(handles, { x: 18, y: 1 }, 8, 'mid');
    expect(hit).toEqual({ kind: 'edge', a: 0, b: 1, point: [10, 0] });
  });

  it('自由点：落在点击处映射到边上的位置', () => {
    const hit = addHitOf(handles, { x: 18, y: 1 }, 8, 'free');
    expect(hit?.kind).toBe('edge');
    expect(hit?.point[0]).toBeCloseTo(18);
    expect(hit?.point[1]).toBeCloseTo(0);
  });

  it('离边太远 = null', () => {
    expect(addHitOf(handles, { x: 10, y: 10 }, 8, 'mid')).toBeNull();
  });
});
