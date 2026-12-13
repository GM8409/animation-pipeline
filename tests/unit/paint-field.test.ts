import { describe, expect, it } from 'vitest';
import { fieldRadiusPx, fieldStep } from '../../host/paint/canvas/paint-canvas-field.ts';

const fit = { scale: 1, ox: 0, oy: 0 };

describe('引力场（M2-04）', () => {
  it('指针正下方的点整段跟手，圆外的点不动', () => {
    const drag = { points: [[20, 10], [500, 500]] as const, last: { x: 10, y: 10 } };
    const out = fieldStep(drag, { x: 20, y: 10 }, 40, fit, drag.points);
    expect(out[0]).toEqual([30, 10]);
    expect(out[1]).toEqual([500, 500]);
  });

  it('半径边缘权重为 0，半程按 smoothstep(0.5)=0.5', () => {
    const drag = { points: [[50, 0], [25, 0]] as const, last: { x: -10, y: 0 } };
    const out = fieldStep(drag, { x: 0, y: 0 }, 50, fit, drag.points);
    expect(out[0]).toEqual([50, 0]);
    expect(out[1]![0]).toBeCloseTo(30);
  });

  it('半径按画布短边的百分比，且不小于 4px', () => {
    expect(fieldRadiusPx(14, 800, 600)).toBeCloseTo(84);
    expect(fieldRadiusPx(2, 100, 100)).toBe(4);
  });

  it('位移在局部坐标里加权：scale=2 时同屏位移只落一半', () => {
    const drag = { points: [[10, 0]] as const, last: { x: 0, y: 0 } };
    const out = fieldStep(drag, { x: 10, y: 0 }, 40, { scale: 2, ox: 0, oy: 0 }, drag.points);
    expect(out[0]![0]).toBeCloseTo(14.21875);
  });
});
