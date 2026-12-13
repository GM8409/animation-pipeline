// 创建几何的纯函数：拖框 / 逐点 → 点集、面、线、派生盒。
//
// 这些数最终会过 PrototypeSchema，所以水平线也要给正高（0.01 的厚度），
// 矩形 / 圆形 / 多边形必须留下可直接渲染的 `faces`，线只留 `wires`。
import { describe, expect, it } from 'vitest';
import { boxOfPoints, dragBoxOf, partFromDrag, partFromPoints } from '../../host/paint/ops/paint-create.ts';

describe('创建几何', () => {
  it('矩形：四角一面，盒就是拖框', () => {
    const part = partFromDrag('rect', [10, 20], [50, 70]);
    expect(part?.box).toEqual({ x: 10, y: 20, w: 40, h: 50 });
    expect(part?.points).toEqual([[10, 20], [50, 20], [50, 70], [10, 70]]);
    expect(part?.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
  });

  it('圆形：24 个顶点一圈，盒仍是拖框', () => {
    const part = partFromDrag('circle', [0, 0], [100, 50]);
    expect(part?.points).toHaveLength(24);
    expect(part?.box).toEqual({ x: 0, y: 0, w: 100, h: 50 });
    expect(part?.faces?.[0]?.loop).toHaveLength(24);
  });

  it('线：两点补一个中点，三根线；水平线留 0.01 高度，盒是真实包围盒', () => {
    const part = partFromPoints('line', [[0, 0], [100, 0]]);
    expect(part?.points?.length).toBe(3);
    expect(part?.wires).toHaveLength(2);
    expect(part?.faces).toBeUndefined();
    expect(part?.fill).toBeNull();
    expect(part?.box.h).toBeGreaterThan(0);
    expect(boxOfPoints(part!.points!)).toEqual(part?.box);
  });

  it('多边形：首尾重合去重，闭合成一面；少于 3 点拒', () => {
    const part = partFromPoints('poly', [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]]);
    expect(part?.points).toHaveLength(4);
    expect(part?.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
    expect(partFromPoints('poly', [[0, 0], [10, 0]])).toBeNull();
  });

  it('矩形「正方形」：按较长边取方，拖框不再决定长宽', () => {
    const part = partFromDrag('rect', [0, 0], [100, 40], { rectShape: 'square' });
    expect(part?.box).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });

  it('创建期圆角：在四角切点补点，盒仍按新点集算；与实例平滑不是一回事', () => {
    const part = partFromDrag('rect', [0, 0], [100, 100], { fillet: 50, segs: 4 });
    expect(part?.points?.length).toBeGreaterThan(4);
    expect(part?.faces?.[0]?.loop.length).toBe(part?.points?.length);
    expect(part?.box).toMatchObject({ x: 0, y: 0, w: 100, h: 100 });
  });

  it('圆形顶点数可选：8 点就是 8 点，夹在 3–512', () => {
    const part = partFromDrag('circle', [0, 0], [100, 100], { verts: 8 });
    expect(part?.points).toHaveLength(8);
    expect(partFromDrag('circle', [0, 0], [100, 100], { verts: 1 })?.points).toHaveLength(3);
  });

  it('退化拖拽 / 零面积点集不收', () => {
    expect(dragBoxOf([0, 0], [0, 10])).toBeNull();
    expect(boxOfPoints([[0, 0], [10, 0]])).toBeNull();
  });
});
