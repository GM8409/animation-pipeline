// 超级选择命中：骨优先；部件按 figPartBoxes 的底层→顶层顺序取第一个命中。
//
// 和普通对象选择的“最上层优先”刻意相反——超级选择的用途就是透过上面的件点到底下那件。
import { describe, expect, it } from 'vitest';
import type { CanvasProto } from '../../host/paint/canvas/paint-canvas-geom';
import { superHitOf } from '../../host/paint/canvas/paint-super-pick';

function protoOf(locked = false): CanvasProto {
  return {
    kind: 'pick',
    engine: 'fig',
    unit: 1,
    bones: [],
    parts: [
      { id: 'a', layer: 'l1', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape' } },
      { id: 'b', layer: 'l1', box: { x: 20, y: 20, w: 100, h: 100 }, paint: { type: 'shape' } },
      { id: 'c', layer: 'l1', box: { x: 40, y: 40, w: 100, h: 100 }, paint: { type: 'shape' } },
    ],
    layers: [{ id: 'l1', name: '图层 1', locked }],
  } as unknown as CanvasProto;
}

const boxes = [
  { id: 'a', box: { x: 0, y: 0, w: 100, h: 100 } },
  { id: 'b', box: { x: 20, y: 20, w: 100, h: 100 } },
  { id: 'c', box: { x: 40, y: 40, w: 100, h: 100 } },
];

describe('超级选择命中 · 重叠取最底层', () => {
  it('三件叠在一起时选最底层 a，不是最后画的 c', () => {
    expect(superHitOf({ x: 60, y: 60 }, protoOf(), [], boxes, 1)).toEqual({ part: 'a', bone: null, x: 60, y: 60 });
  });

  it('只有上层覆盖的位置仍按实际覆盖选', () => {
    expect(superHitOf({ x: 110, y: 110 }, protoOf(), [], boxes, 1)).toEqual({ part: 'b', bone: null, x: 110, y: 110 });
  });

  it('锁定层里的件不参与穿透拾取', () => {
    expect(superHitOf({ x: 60, y: 60 }, protoOf(true), [], boxes, 1)).toEqual({ part: null, bone: null, x: 60, y: 60 });
  });

  it('空白处返回空，不误选底层', () => {
    expect(superHitOf({ x: 300, y: 300 }, protoOf(), [], boxes, 1)).toEqual({ part: null, bone: null, x: 300, y: 300 });
  });

  it('骨盖住部件时骨优先', () => {
    const stick = { id: 'upper', x1: 0, y1: 0, x2: 100, y2: 0 };
    expect(superHitOf({ x: 50, y: 0 }, protoOf(), [stick], boxes, 1)).toEqual({ part: null, bone: 'upper', x: 50, y: 0 });
  });
});
