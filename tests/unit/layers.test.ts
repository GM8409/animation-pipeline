// B8k · 图层读取：层序 = 整层 z（底→顶），层内顺序 = parts 数组顺序
import { describe, expect, it } from 'vitest';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { layerIdOf, layersOf, orderedPartsOf, partsOfLayer } from '../../runtime/interpreters/layers.ts';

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

  it('旧 proto 没有 layers：折成单默认层，所有部件都在这一层', () => {
    const doc = proto([part('a'), part('b')]);
    expect(layersOf(doc).map((layer) => layer.id)).toEqual(['layer1']);
    expect(layerIdOf(doc, doc.parts[0]!)).toBe('layer1');
    expect(orderedPartsOf(doc).map((item) => item.id)).toEqual(['a', 'b']);
  });
});
