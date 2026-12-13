// 组缩放的纯几何：8 个方柄的位置、投影比、世界中心 → 局部、预览是不是同中心等比缩。
//
// 与 `paint-rotate.test.ts` 同一套断言风格：只验比例关系，不钉具体屏幕像素。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import { groupObbOf } from '../../host/paint/canvas/paint-canvas-rotate';
import { obbScaleHandlesOf, scaleEditsOf, scaleFactorAt, scaledPreviewOf } from '../../host/paint/canvas/paint-canvas-scale';
import { partFrameOf } from '../../host/paint/canvas/paint-geom';
import { pivotOf } from '../../runtime/interpreters/fig-frames';
import type { Part } from '../../contract/schema/fig';

const parse = (raw: unknown) => {
  const result = PrototypeSchema.safeParse(raw);
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  if (result.data.engine !== 'fig') throw new Error('不是 fig 原型');
  return result.data;
};

const proto = () =>
  parse({
    kind: 'two',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [],
    parts: [
      { id: 'a', box: { x: 0, y: 0, w: 20, h: 10 }, paint: { type: 'shape', fill: '#fff' } },
      { id: 'b', box: { x: 50, y: 0, w: 20, h: 10 }, paint: { type: 'shape', fill: '#000' } },
    ],
  });

describe('组缩放 · 柄与系数', () => {
  it('8 个柄在 OBB 上：四角 + 四边中点，朝外 1 倍/0 倍的两个都落位', () => {
    const handles = obbScaleHandlesOf({ cx: 0, cy: 0, hw: 10, hh: 5, rot: 0 });
    expect(handles).toHaveLength(8);
    expect(handles[0]).toEqual({ x: -10, y: -5 });
    expect(handles[4]).toEqual({ x: 10, y: 5 });
    expect(handles[1]).toEqual({ x: 0, y: -5 });
    expect(handles[3]).toEqual({ x: 10, y: 0 });
  });

  it('投影比：沿起手轴外拖 = 半径比；垂直拖动 = 1；退回中心附近夹到 0.02', () => {
    const center = { x: 0, y: 0 };
    const from = { x: 10, y: 0 };
    expect(scaleFactorAt(center, from, { x: 20, y: 0 })).toBeCloseTo(2, 9);
    expect(scaleFactorAt(center, from, { x: 10, y: 50 })).toBeCloseTo(1, 9);
    expect(scaleFactorAt(center, from, { x: 0, y: 0 })).toBe(0.02);
    expect(scaleFactorAt(center, from, { x: -20, y: 0 })).toBe(0.02);
  });
});

describe('组缩放 · 一次 scaleAll = 每块都绕同一世界中心等比缩', () => {
  it('世界组中心先落进各自骨局部，再按同一倍率缩', () => {
    const p = proto();
    const center = { x: 35, y: 5 };
    const edits = scaleEditsOf(p, ['a', 'b'], center, 1.5);
    expect(edits.map((edit) => edit.factor)).toEqual([1.5, 1.5]);
    expect(edits[0]!.origin).toEqual([center.x, center.y]);
    const next = scaledPreviewOf(p, edits);
    scaleCheck(p, ['a', 'b'], ['a', 'b'].map((id) => next.parts.find((part) => part.id === id)!), center, 1.5);
  });
});

/** 断言每块的每个世界角点 = 原角点绕 `center` 缩 `k` 倍（中心面斑不变）。 */
function scaleCheck(
  before: ReturnType<typeof proto>,
  ids: readonly string[],
  after: readonly Part[],
  center: { x: number; y: number },
  k: number,
): void {
  ids.forEach((id, i) => {
    const frame = partFrameOf(before, id)!;
    const was = boxCornersWorld(before.parts.find((part) => part.id === id)!, frame);
    const is = boxCornersWorld(after[i]!, frame);
    const wasPivot = frame.toWorld(pointOf(pivotOf(before.parts.find((part) => part.id === id)!)));
    const isPivot = frame.toWorld(pointOf(pivotOf(after[i]!)));
    expect(isPivot.x).toBeCloseTo(center.x + (wasPivot.x - center.x) * k, 3);
    expect(isPivot.y).toBeCloseTo(center.y + (wasPivot.y - center.y) * k, 3);
    was.forEach((point, c) => {
      expect(is[c]!.x).toBeCloseTo(center.x + (point.x - center.x) * k, 3);
      expect(is[c]!.y).toBeCloseTo(center.y + (point.y - center.y) * k, 3);
    });
  });
}

/** 盒四角 → 骨局部 → 世界；两条测试数据都没有 `rot`，角点就是盒角。 */
function boxCornersWorld(part: Part, frame: ReturnType<typeof partFrameOf> & object) {
  const { x, y, w, h } = part.box;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => frame.toWorld({ x: px!, y: py! }));
}

const pointOf = ([x, y]: readonly [number, number]) => ({ x, y });

