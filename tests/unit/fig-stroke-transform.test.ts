import { describe, expect, it } from 'vitest';
import { fitStrokes, makeStrokePart } from '../../runtime/interpreters/fig-strokes.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type CanvasProto = Extract<Prototype, { engine: 'fig' }>;
const stroke = { points: [[0, 0], [10, 0]] as [number, number][], color: '#f00', width: 4 };

function protoOf(part: ReturnType<typeof makeStrokePart>): CanvasProto {
  return { engine: 'fig', unit: 1, bones: [], parts: [part], layers: [] } as unknown as CanvasProto;
}

describe('手绘实例随盒缩放（M2-05）', () => {
  it('等比放大：点跟盒走，线宽同倍', () => {
    const out = fitStrokes([stroke], { x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 20 });
    expect(out[0]!.points).toEqual([[0, 0], [20, 0]]);
    expect(out[0]!.width).toBeCloseTo(8);
  });

  it('整件平移：点跟着盒原点搬', () => {
    const out = fitStrokes([stroke], { x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 7, w: 10, h: 10 });
    expect(out[0]!.points).toEqual([[5, 7], [15, 7]]);
    expect(out[0]!.width).toBe(4);
  });

  it('非等比拉伸：线宽取几何平均，不跟着单轴爆粗', () => {
    const out = fitStrokes([stroke], { x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 40, h: 10 });
    expect(out[0]!.points).toEqual([[0, 0], [40, 0]]);
    expect(out[0]!.width).toBeCloseTo(8);
  });

  it('走 `editPartOf` 改盒：手绘实例的笔迹一起动', () => {
    const part = makeStrokePart('p1', [{ ...stroke, points: [[0, 0], [10, 10]] }]);
    const proto = protoOf(part);
    const old = part.box;
    const to = { x: 10, y: 10, w: 20, h: 20 };
    const out = editPartOf(proto, { k: 'box', part: 'p1', box: to });
    const paint = out.parts[0]!.paint;
    const sx = to.w / old.w;
    const sy = to.h / old.h;
    expect(paint.type).toBe('paint');
    if (paint.type === 'paint') {
      // 手绘笔迹存的是盒局部坐标（原点 0,0）：新盒原点不写进点里，只按宽高缩放。
      expect(paint.strokes[0]!.points).toEqual([
        [(0 - old.x) * sx, (0 - old.y) * sy],
        [(10 - old.x) * sx, (10 - old.y) * sy],
      ]);
    }
    expect(out.parts[0]!.box).toEqual(to);
  });

  it('几何实例挂的笔迹也跟着盒缩放', () => {
    const proto = protoOf({
      id: 'g1',
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', strokes: [{ ...stroke }] },
    } as never);
    const out = editPartOf(proto, { k: 'box', part: 'g1', box: { x: 0, y: 0, w: 20, h: 20 } });
    const paint = out.parts[0]!.paint;
    if (paint.type === 'shape') expect(paint.strokes![0]!.points).toEqual([[0, 0], [20, 0]]);
  });
});
