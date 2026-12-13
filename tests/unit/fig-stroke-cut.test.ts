import { describe, expect, it } from 'vitest';
import { eraseStrokes, strokeNear, cutStroke } from '../../runtime/interpreters/fig-stroke-cut.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import type { FigProto } from '../../contract/schema/fig.ts';
import type { Stroke } from '../../runtime/interpreters/fig-strokes.ts';

const stroke = (points: readonly (readonly [number, number])[], width = 4): Stroke => ({
  color: '#000',
  width,
  points: points.map(([x, y]) => [x, y] as [number, number]),
});

const proto = (): FigProto => ({
  kind: 'cut',
  engine: 'fig',
  unit: 1,
  layers: [{ id: 'layer1' }],
  bones: [],
  parts: [
    {
      id: 'ink',
      box: { x: 0, y: 0, w: 100, h: 20 },
      layer: 'layer1',
      paint: { type: 'paint', strokes: [stroke([[0, 10], [100, 10]])] },
    },
    {
      id: 'geo',
      box: { x: 0, y: 0, w: 20, h: 20 },
      layer: 'layer1',
      paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20]], faces: [{ loop: [0, 1, 2] }], strokes: [stroke([[0, 0], [20, 20]])] },
    },
  ],
});

describe('手绘橡皮（M2-03）', () => {
  it('整笔档：擦到的那笔整条消失，没碰到的原样留下', () => {
    const a = stroke([[0, 10], [50, 10]]);
    const b = stroke([[0, 90], [50, 90]]);
    const out = eraseStrokes([a, b], [25, 10], 6, false);
    expect(out.hit).toBe(true);
    expect(out.strokes).toHaveLength(1);
    expect(out.strokes[0]!.points[0]).toEqual([0, 90]);
  });

  it('精细档：横穿橡皮圆的一笔被切成两段，断口在圆外', () => {
    const out = cutStroke(stroke([[0, 0], [100, 0]]), [50, 0], 10);
    expect(out).not.toBeNull();
    expect(out).toHaveLength(2);
    expect(out![0]!.points.at(-1)![0]).toBeLessThanOrEqual(40);
    expect(out![1]!.points[0]![0]).toBeGreaterThanOrEqual(60);
  });

  it('没碰到：hit=false，笔迹表不变', () => {
    const a = stroke([[0, 0], [10, 0]]);
    const out = eraseStrokes([a], [500, 500], 5, true);
    expect(out.hit).toBe(false);
    expect(out.strokes).toEqual([a]);
    expect(strokeNear(a, [6, 1], 2)).toBe(true);
  });

  it('整笔擦空之后手绘实例被删块（draw 的 changeList）', () => {
    const out = editPartOf(proto(), { k: 'strokeErase', part: 'ink', strokes: [] });
    expect(out.parts.map((part) => part.id)).toEqual(['geo']);
  });

  it('几何实例擦空只丢 strokes 字段，块与几何都在', () => {
    const out = editPartOf(proto(), { k: 'strokeErase', part: 'geo', strokes: [] });
    const geo = out.parts.find((part) => part.id === 'geo')!;
    expect(geo.paint.type).toBe('shape');
    expect(geo.paint.type === 'shape' ? geo.paint.strokes : 'x').toBeUndefined();
  });

  it('手绘实例擦剩一段：盒按剩余笔迹重算', () => {
    const out = editPartOf(proto(), { k: 'strokeErase', part: 'ink', strokes: [stroke([[10, 5], [30, 5]])] });
    const ink = out.parts.find((part) => part.id === 'ink')!;
    expect(ink.box.x).toBe(8);
    expect(ink.box.w).toBe(24);
  });
});
