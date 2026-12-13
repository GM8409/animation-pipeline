import { describe, expect, it } from 'vitest';
import { isLayerEdit, layerEditOf, layersOf } from '../../runtime/interpreters/layers.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const proto = {
  engine: 'fig',
  unit: 1,
  bones: [],
  layers: [{ id: 'l1', name: '底' }, { id: 'l2', name: '顶' }],
  parts: [
    { id: 'a', layer: 'l1', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff', radius: 0 } },
    { id: 'b', layer: 'l2', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff', radius: 0 } },
  ],
} as unknown as FigProto;

describe('图层批量操作（M3-02）', () => {
  it('全隐 / 全显：一次改所有层，部件顺序不动', () => {
    const hidden = layerEditOf(proto, { k: 'layersVisible', visible: false });
    expect(hidden.proto.layers.map((layer) => layer.visible)).toEqual([false, false]);
    expect(hidden.proto.parts.map((part) => part.id)).toEqual(['a', 'b']);
    const shown = layerEditOf(hidden.proto, { k: 'layersVisible', visible: true });
    expect(shown.proto.layers.map((layer) => layer.visible)).toEqual([true, true]);
  });

  it('全锁 / 全解', () => {
    const locked = layerEditOf(proto, { k: 'layersLock', locked: true });
    expect(locked.proto.layers.map((layer) => layer.locked)).toEqual([true, true]);
    const open = layerEditOf(locked.proto, { k: 'layersLock', locked: false });
    expect(open.proto.layers.map((layer) => layer.locked)).toEqual([false, false]);
  });

  it('上移一层：层序对调，部件顺序与归属不变', () => {
    const out = layerEditOf(proto, { k: 'layerMove', layer: 'l1', to: 1 });
    expect(layersOf(out.proto).map((layer) => layer.id)).toEqual(['l2', 'l1']);
    expect(out.proto.parts.map((part) => [part.id, part.layer])).toEqual([['a', 'l1'], ['b', 'l2']]);
  });

  it('上移越界夹到顶（不出数组）', () => {
    const out = layerEditOf(proto, { k: 'layerMove', layer: 'l1', to: 99 });
    expect(layersOf(out.proto).map((layer) => layer.id)).toEqual(['l2', 'l1']);
  });

  it('批量编辑进 `isLayerEdit` 分派', () => {
    expect(isLayerEdit({ k: 'layersVisible' })).toBe(true);
    expect(isLayerEdit({ k: 'layersLock' })).toBe(true);
  });
});
