// B8i · 视口网格：两档 5 倍关系 + 主格约 44 px（draw 的 0.02 / 0.1 在它单位制下的屏幕密度）
import { describe, expect, it } from 'vitest';
import { gridSteps } from '../../host/paint/canvas/backdrop';

describe('gridSteps', () => {
  it('draw 的单位制（440 px/单位）下就是 0.02 / 0.1', () => {
    const [minor, major] = gridSteps(440);
    expect(major).toBeCloseTo(0.1, 9);
    expect(minor).toBeCloseTo(0.02, 9);
    expect(major / minor).toBeCloseTo(5, 9);
  });

  it('我们的像素量级（3.75）下取 2 / 10，主格仍是四十来像素', () => {
    const [minor, major] = gridSteps(3.75);
    expect(major).toBeCloseTo(10, 9);
    expect(minor).toBeCloseTo(2, 9);
    expect(major * 3.75).toBeGreaterThan(36);
    expect(major * 3.75).toBeLessThan(50);
  });

  it('每档都是 1/2/5 × 10^n，两档差 5 倍', () => {
    for (const scale of [0.5, 1, 3.75, 10, 100, 440, 2000]) {
      const [minor, major] = gridSteps(scale);
      expect(major / minor).toBeCloseTo(5, 9);
      const norm = major / 10 ** Math.floor(Math.log10(major));
      expect([1, 2, 5, 10]).toContain(Math.round(norm));
    }
  });
});
