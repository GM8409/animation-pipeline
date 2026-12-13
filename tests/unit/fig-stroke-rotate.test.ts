import { describe, expect, it } from 'vitest';
import { makeStrokePart } from '../../runtime/interpreters/fig-strokes.ts';
import { rotatePartOf } from '../../runtime/interpreters/fig-part-rotate.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type CanvasProto = Extract<Prototype, { engine: 'fig' }>;

function protoOf(part: ReturnType<typeof makeStrokePart>): CanvasProto {
  return { engine: 'fig', unit: 1, bones: [], parts: [part], layers: [] } as unknown as CanvasProto;
}

describe('手绘实例旋转（M2-05）', () => {
  it('绕自己的中心转 90°：盒搬位、笔迹不动、rot 记上', () => {
    const part = makeStrokePart('p1', [
      { points: [[0, 0], [10, 0], [10, 10]] as [number, number][], color: '#f00', width: 4 },
    ]);
    const proto = protoOf(part);
    const cx = part.box.x + part.box.w / 2;
    const cy = part.box.y + part.box.h / 2;
    const out = rotatePartOf(proto, 'p1', 90, [cx, cy]);
    const next = out.parts[0]!;
    expect(next.rot).toBe(90);
    expect(next.pivot![0]).toBeCloseTo(cx);
    expect(next.pivot![1]).toBeCloseTo(cy);
    // 绕自己中心转 → 盒中心不动
    expect(next.box.x + next.box.w / 2).toBeCloseTo(cx);
    expect(next.box.y + next.box.h / 2).toBeCloseTo(cy);
    // 笔迹仍是盒局部坐标（没被旋转进点里，避免渲染再转一次）
    if (next.paint.type === 'paint') expect(next.paint.strokes[0]!.points).toEqual([[2, 2], [12, 2], [12, 12]]);
  });

  it('绕外部点转 90°：盒中心跟着绕过去', () => {
    const part = makeStrokePart('p1', [{ points: [[0, 0], [10, 0]] as [number, number][], color: '#f00', width: 4 }]);
    const proto = protoOf(part);
    const cx = part.box.x + part.box.w / 2;
    const cy = part.box.y + part.box.h / 2;
    const out = rotatePartOf(proto, 'p1', 90, [cx + 100, cy]);
    const next = out.parts[0]!;
    expect(next.box.x + next.box.w / 2).toBeCloseTo(cx + 100);
    expect(next.box.y + next.box.h / 2).toBeCloseTo(cy - 100);
  });
});
