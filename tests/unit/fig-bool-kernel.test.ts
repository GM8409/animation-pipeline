// 布尔内核：只测环结果（面积 / 环数 / 洞方向），不测 UI 与工程写盘。
import { describe, expect, it } from 'vitest';
import { boolRings, signedArea } from '../../runtime/interpreters/fig-bool-kernel.ts';
import type { Ring } from '../../runtime/interpreters/fig-bool-kernel.ts';

const square = (x: number, y: number, size: number): Ring => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];

const areaOf = (rings: readonly Ring[]): number =>
  rings.reduce((sum, ring) => sum + signedArea(ring), 0);

describe('多边形布尔内核', () => {
  const A = [square(0, 0, 2)];
  const B = [square(1, 1, 2)];

  it('两个相交方块：并集 = 7、交集 = 1、差集 = 3', () => {
    const union = boolRings(A, B, 'union');
    expect(union).toHaveLength(1);
    expect(union[0]).toHaveLength(8);
    expect(areaOf(union)).toBeCloseTo(7, 9);

    const inter = boolRings(A, B, 'intersect');
    expect(inter).toHaveLength(1);
    expect(inter[0]).toHaveLength(4);
    expect(areaOf(inter)).toBeCloseTo(1, 9);

    const diff = boolRings(A, B, 'diff');
    expect(diff).toHaveLength(1);
    expect(diff[0]).toHaveLength(6);
    expect(areaOf(diff)).toBeCloseTo(3, 9);
  });

  it('不相交：并集两环，交集为空，差集原样', () => {
    const far = [square(10, 10, 1)];
    expect(boolRings(A, far, 'union')).toHaveLength(2);
    expect(boolRings(A, far, 'intersect')).toHaveLength(0);
    expect(areaOf(boolRings(A, far, 'diff'))).toBeCloseTo(4, 9);
  });

  it('完全包含的差集：外环保留，内环反向成洞', () => {
    const inner = [square(0.5, 0.5, 1)];
    const diff = boolRings(A, inner, 'diff');
    expect(diff).toHaveLength(2);
    expect(diff[0]!.length).toBeGreaterThanOrEqual(4);
    expect(areaOf(diff)).toBeCloseTo(3, 9);
    expect(diff.some((ring) => signedArea(ring) < 0)).toBe(true);
  });

  it('输入环反向也归一化：外环面积仍为正', () => {
    const reversed: Ring = [...B[0]!].reverse();
    const out = boolRings(A, [reversed], 'union');
    expect(out.length).toBe(1);
    expect(areaOf(out)).toBeCloseTo(7, 9);
    expect(signedArea(out[0]!)).toBeGreaterThan(0);
  });
});
