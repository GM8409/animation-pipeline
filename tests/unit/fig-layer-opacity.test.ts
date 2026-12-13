import { describe, expect, it } from 'vitest';
import { isLayerEdit, layerEditOf, layersOf } from '../../runtime/interpreters/layers.ts';
import { validate } from '../../contract/validate.ts';
import { PrototypeSchema } from '../../contract/schema/prototype.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;

const proto = {
  engine: 'fig',
  kind: 'op',
  unit: 1,
  bones: [],
  layers: [{ id: 'l1', name: '底' }, { id: 'l2', name: '顶' }],
  parts: [
    { id: 'a', layer: 'l1', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'b', layer: 'l2', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
  ],
} as unknown as FigProto;

const opacityOf = (p: FigProto, id: string): number | undefined => layersOf(p).find((layer) => layer.id === id)?.opacity;

describe('整层不透明度（M3-03）', () => {
  it('只改目标层，另一层不动', () => {
    const out = layerEditOf(proto, { k: 'layerOpacity', layer: 'l2', opacity: 0.4 });
    expect(opacityOf(out.proto, 'l2')).toBe(0.4);
    expect(opacityOf(out.proto, 'l1')).toBeUndefined();
    expect(out.proto.parts.map((part) => part.id)).toEqual(['a', 'b']);
  });

  it('越界夹到 0–1', () => {
    expect(opacityOf(layerEditOf(proto, { k: 'layerOpacity', layer: 'l1', opacity: -3 }).proto, 'l1')).toBe(0);
    expect(opacityOf(layerEditOf(proto, { k: 'layerOpacity', layer: 'l1', opacity: 9 }).proto, 'l1')).toBe(1);
  });

  it('层不存在时抛错（写盘前就会被 schema 再拦一次）', () => {
    expect(() => layerEditOf(proto, { k: 'layerOpacity', layer: 'nope', opacity: 0.5 })).toThrow();
  });

  it('写进 schema 后仍是合法原型（0–1 才收）', () => {
    const ok = layerEditOf(proto, { k: 'layerOpacity', layer: 'l1', opacity: 0.25 }).proto;
    expect(validate(PrototypeSchema, ok, 'proto.json').ok).toBe(true);
    const bad = { ...ok, layers: [{ id: 'l1', name: '底', opacity: 1.5 }] };
    expect(validate(PrototypeSchema, bad, 'proto.json').ok).toBe(false);
  });

  it('进 `isLayerEdit` 分派', () => {
    expect(isLayerEdit({ k: 'layerOpacity' })).toBe(true);
  });
});
