import { describe, expect, it } from 'vitest';
import { layerBoxOf } from '../../host/paint/canvas/paint-layer-focus.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type CanvasProto = Extract<Prototype, { engine: 'fig' }>;

const proto = {
  engine: 'fig',
  unit: 1,
  bones: [],
  layers: [{ id: 'L1' }, { id: 'L2' }, { id: 'L3' }],
  parts: [
    { id: 'a', layer: 'L1', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff', radius: 0 } },
    { id: 'b', layer: 'L1', box: { x: 20, y: 5, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff', radius: 0 } },
    { id: 'c', layer: 'L2', box: { x: 100, y: 100, w: 5, h: 5 }, paint: { type: 'shape', fill: '#fff', radius: 0 }, visible: false },
  ],
} as unknown as CanvasProto;

describe('视角锚定到图层（M3-01）', () => {
  it('单层的盒 = 该层所有可见部件的并集', () => {
    expect(layerBoxOf(proto, 'L1', {})).toEqual({ x: 0, y: 0, w: 30, h: 15 });
  });

  it('空层返回 null（按钮据此禁用）', () => {
    expect(layerBoxOf(proto, 'L3', {})).toBeNull();
  });

  it('整层隐藏的部件不参与量盒', () => {
    expect(layerBoxOf(proto, 'L2', {})).toBeNull();
  });
});
