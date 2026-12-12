// B8k · 图层读取：层序 = 整层 z（底→顶），层内顺序 = parts 数组顺序
import { describe, expect, it } from 'vitest';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { layerEditOf, layerIdOf, layersOf, orderedPartsOf, partsOfLayer } from '../../runtime/interpreters/layers.ts';

function part(id: string, layer?: string): Part {
  return {
    id,
    ...(layer === undefined ? {} : { layer }),
    box: { x: 0, y: 0, w: 10, h: 10 },
    paint: {
      type: 'shape',
      points: [[0, 0], [10, 0], [10, 10], [0, 10]],
      faces: [{ loop: [0, 1, 2, 3] }],
    },
  };
}

function proto(parts: Part[], layers?: FigProto['layers']): FigProto {
  return { kind: 'test', engine: 'fig', bones: [], parts, ...(layers === undefined ? {} : { layers }) };
}

describe('layer order', () => {
  it('先层序再层内 parts 顺序；底层的 b 画在顶层 a/c 之前', () => {
    const doc = proto(
      [part('a', 'front'), part('b', 'back'), part('c', 'front')],
      [{ id: 'back', name: '底' }, { id: 'front', name: '顶' }],
    );
    expect(orderedPartsOf(doc).map((item) => item.id)).toEqual(['b', 'a', 'c']);
    expect(partsOfLayer(doc, 'front').map((item) => item.id)).toEqual(['a', 'c']);
  });

  it('隐藏层整层跳过；可见层内部件不动', () => {
    const doc = proto(
      [part('a', 'back'), part('b', 'front')],
      [{ id: 'back', visible: false }, { id: 'front' }],
    );
    expect(orderedPartsOf(doc).map((item) => item.id)).toEqual(['b']);
  });

  it('实例自身 visible=false 跳过，层仍然在树里', () => {
    const doc = proto([part('a'), { ...part('b'), visible: false }, part('c')]);
    expect(orderedPartsOf(doc).map((item) => item.id)).toEqual(['a', 'c']);
    expect(partsOfLayer(doc, 'layer1').map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('旧 proto 没有 layers：折成单默认层，所有部件都在这一层', () => {
    const doc = proto([part('a'), part('b')]);
    expect(layersOf(doc).map((layer) => layer.id)).toEqual(['layer1']);
    expect(layerIdOf(doc, doc.parts[0]!)).toBe('layer1');
    expect(orderedPartsOf(doc).map((item) => item.id)).toEqual(['a', 'b']);
  });
});

describe('layer edits', () => {
  it('旧 proto 加层：老部件先归默认层，新层在顶层', () => {
    const doc = proto([part('a'), part('b')]);
    const out = layerEditOf(doc, { k: 'layerAdd' });
    expect(out.layer).toBe('layer2');
    expect(out.proto.layers?.map((layer) => layer.id)).toEqual(['layer1', 'layer2']);
    expect(out.proto.parts.map((item) => [item.id, item.layer])).toEqual([['a', 'layer1'], ['b', 'layer1']]);
  });

  it('复制层：插在源层上方，部件换 id 并归入新层', () => {
    const doc = proto([part('a', 'front'), part('b', 'back')], [{ id: 'back' }, { id: 'front' }]);
    const out = layerEditOf(doc, { k: 'layerDup', layer: 'front' });
    expect(out.layer).toBe('layer3');
    expect(out.proto.layers?.map((layer) => layer.id)).toEqual(['back', 'front', 'layer3']);
    const copy = out.proto.parts.filter((item) => item.layer === 'layer3');
    expect(copy).toHaveLength(1);
    expect(copy[0]!.id).not.toBe('a');
  });

  it('删层：连同层内部件一起删；最后一层拒绝', () => {
    const doc = proto([part('a', 'back'), part('b', 'front')], [{ id: 'back' }, { id: 'front' }]);
    const out = layerEditOf(doc, { k: 'layerDelete', layer: 'back' });
    expect(out.proto.layers?.map((layer) => layer.id)).toEqual(['front']);
    expect(out.proto.parts.map((item) => item.id)).toEqual(['b']);
    expect(() => layerEditOf(proto([part('a')]), { k: 'layerDelete', layer: 'layer1' })).toThrow('至少保留一层');
  });

  it('层序 / 显隐 / 改名 / 部件移层都只改这份 proto', () => {
    const doc = proto([part('a', 'back'), part('b', 'front')], [{ id: 'back' }, { id: 'front' }]);
    const moved = layerEditOf(doc, { k: 'layerMove', layer: 'front', to: 0 });
    expect(moved.proto.layers?.map((layer) => layer.id)).toEqual(['front', 'back']);
    const hidden = layerEditOf(doc, { k: 'layerVisible', layer: 'back', visible: false });
    expect(hidden.proto.layers?.[0]?.visible).toBe(false);
    const renamed = layerEditOf(doc, { k: 'layerRename', layer: 'front', name: ' 前景 ' });
    expect(renamed.proto.layers?.[1]?.name).toBe('前景');
    expect(() => layerEditOf(doc, { k: 'layerRename', layer: 'front', name: '  ' })).toThrow('图层名不能为空');
    const into = layerEditOf(doc, { k: 'partLayer', part: 'a', layer: 'front' });
    expect(into.proto.parts.find((item) => item.id === 'a')?.layer).toBe('front');
    const hiddenPart = layerEditOf(doc, { k: 'partVisible', part: 'a', visible: false });
    expect(hiddenPart.proto.parts.find((item) => item.id === 'a')?.visible).toBe(false);
    expect(hiddenPart.layer).toBe('back');
    // 原文档没被改
    expect(doc.layers?.[0]?.visible).toBeUndefined();
    expect(doc.parts[0]?.layer).toBe('back');
  });
});
