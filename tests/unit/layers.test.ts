// B8k · 图层读取：层序 = 整层 z（底→顶），层内顺序 = parts 数组顺序
import { describe, expect, it } from 'vitest';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { layerEditOf, layerIdOf, layersOf, orderedPartsOf, partsOfLayer } from '../../runtime/interpreters/layers.ts';
import { defaultPaintLayerIdOf, isRefLayer, paintLayerIdOf, refLayersOf } from '../../runtime/interpreters/layer-kinds.ts';
import { FigProtoShape } from '../../contract/schema/fig.ts';
import { assertLayers } from '../../contract/schema/fig-layer.ts';

function layerIssues(doc: FigProto): readonly string[] {
  const messages: string[] = [];
  assertLayers(doc, { addIssue: (issue) => { messages.push(issue.message); } });
  return messages;
}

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

function proto(parts: Part[], layers: FigProto['layers'] = [{ id: 'layer1', name: '图层 1' }]): FigProto {
  return { kind: 'test', engine: 'fig', layers, bones: [], parts };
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

  it('没有 part.layer 的旧部件归第一层，顺序不变', () => {
    const doc = proto([part('a'), part('b')]);
    expect(layersOf(doc).map((layer) => layer.id)).toEqual(['layer1']);
    expect(layerIdOf(doc, doc.parts[0]!)).toBe('layer1');
    expect(orderedPartsOf(doc).map((item) => item.id)).toEqual(['a', 'b']);
  });
});

describe('layer edits', () => {
  it('加层：旧部件先归第一层，新层在顶层', () => {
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

describe('reference layers', () => {
  const ref = {
    src: 'media/ref/pic.png',
    name: 'pic.png',
    w: 400,
    h: 300,
    box: { x: 10, y: 20, w: 200, h: 150 },
  };

  it('layerAddRef：追加到顶层、默认锁、带 ref，原 proto 不被改，过 schema', () => {
    const doc = proto([part('a')]);
    const out = layerEditOf(doc, { k: 'layerAddRef', ref });
    expect(out.layer).toBe('layer2');
    expect(out.proto.layers?.map((layer) => [layer.id, layer.kind, layer.locked])).toEqual([
      ['layer1', undefined, undefined],
      ['layer2', 'ref', true],
    ]);
    expect(isRefLayer(out.proto.layers?.[1])).toBe(true);
    expect(refLayersOf(out.proto).map((layer) => layer.ref.src)).toEqual(['media/ref/pic.png']);
    expect(() => FigProtoShape.parse(out.proto)).not.toThrow();
    expect(out.proto.layers?.[0]?.kind).toBeUndefined();
    expect(doc.layers).toHaveLength(1);
    // 参考层不参与部件排序 / 层内列表
    expect(orderedPartsOf(out.proto).map((item) => item.id)).toEqual(['a']);
    expect(partsOfLayer(out.proto, 'layer2')).toEqual([]);
  });

  it('refBox：只改参考层的世界框；普通层 / 零宽高被拒', () => {
    const withRef = layerEditOf(proto([part('a')]), { k: 'layerAddRef', ref }).proto;
    const moved = layerEditOf(withRef, { k: 'refBox', layer: 'layer2', box: { x: 1, y: 2, w: 80, h: 60 } });
    expect(refLayersOf(moved.proto)[0]!.ref.box).toEqual({ x: 1, y: 2, w: 80, h: 60 });
    expect(() => layerEditOf(withRef, { k: 'refBox', layer: 'layer1', box: { x: 0, y: 0, w: 10, h: 10 } })).toThrow('不是参考图层');
    expect(() => layerEditOf(withRef, { k: 'refBox', layer: 'layer2', box: { x: 0, y: 0, w: 0, h: 10 } })).toThrow('宽高必须大于 0');
  });

  it('参考层不能放部件：partLayer / partPull / partMove 目标为参考层都被拒', () => {
    const withRef = layerEditOf(proto([part('a')]), { k: 'layerAddRef', ref }).proto;
    expect(() => layerEditOf(withRef, { k: 'partLayer', part: 'a', layer: 'layer2' })).toThrow('参考图层只放图片');
    expect(() => layerEditOf(withRef, { k: 'partPull', part: 'a', layer: 'layer2' })).toThrow('参考图层只放图片');
    expect(() => layerEditOf(withRef, { k: 'partMove', part: 'a', layer: 'layer2', at: 0 })).toThrow('参考图层只放图片');
  });

  it('删层：有参考层垫着也不能删最后一个绘画层；参考层可删；复制参考层只复制图不复制部件', () => {
    const withRef = layerEditOf(proto([part('a')]), { k: 'layerAddRef', ref }).proto;
    expect(() => layerEditOf(withRef, { k: 'layerDelete', layer: 'layer1' })).toThrow('至少保留一层');
    const delRef = layerEditOf(withRef, { k: 'layerDelete', layer: 'layer2' });
    expect(delRef.proto.layers?.map((layer) => layer.id)).toEqual(['layer1']);
    const dup = layerEditOf(withRef, { k: 'layerDup', layer: 'layer2' });
    expect(dup.proto.layers?.map((layer) => layer.id)).toEqual(['layer1', 'layer2', 'layer3']);
    expect(refLayersOf(dup.proto).map((layer) => layer.ref.src)).toEqual(['media/ref/pic.png', 'media/ref/pic.png']);
    expect(dup.proto.parts.map((item) => item.id)).toEqual(['a']);
    expect(dup.proto.layers?.[2]?.name?.length).toBeLessThanOrEqual(24);
  });

  it('参考层复用显隐 / 锁定 / 不透明度 / 改名 / 层序；缺省绘画层跳过参考层', () => {
    const withRef = layerEditOf(proto([part('a')]), { k: 'layerAddRef', ref }).proto;
    expect(defaultPaintLayerIdOf(withRef)).toBe('layer1');
    expect(paintLayerIdOf(withRef, 'layer2')).toBe('layer1');
    expect(paintLayerIdOf(withRef, null)).toBe('layer1');
    expect(layerEditOf(withRef, { k: 'layerVisible', layer: 'layer2', visible: false }).proto.layers?.[1]?.visible).toBe(false);
    expect(layerEditOf(withRef, { k: 'layerLock', layer: 'layer2', locked: false }).proto.layers?.[1]?.locked).toBe(false);
    expect(layerEditOf(withRef, { k: 'layerOpacity', layer: 'layer2', opacity: 0.35 }).proto.layers?.[1]?.opacity).toBeCloseTo(0.35);
    expect(layerEditOf(withRef, { k: 'layerRename', layer: 'layer2', name: '描图' }).proto.layers?.[1]?.name).toBe('描图');
    expect(layerEditOf(withRef, { k: 'layerMove', layer: 'layer2', to: 0 }).proto.layers?.[0]?.id).toBe('layer2');
  });

  it('schema 拒绝 kind:ref 缺 ref / 带 groups / 普通层带 ref / 部件挂参考层 / 全是参考层', () => {
    const base = proto([]);
    expect(FigProtoShape.safeParse({ ...base, layers: [{ id: 'r', kind: 'ref' }] }).success).toBe(false);
    expect(FigProtoShape.safeParse({ ...base, layers: [{ id: 'r', kind: 'ref', ref, groups: [{ id: 'g', shapeIds: [] }] }] }).success).toBe(false);
    expect(FigProtoShape.safeParse({ ...base, layers: [{ id: 'p', ref }] }).success).toBe(false);
    const refPow = layerEditOf(base, { k: 'layerAddRef', ref }).proto;
    expect(layerIssues({ ...refPow, parts: [part('a', 'layer2')] }).join('|')).toContain('部件不能归属参考图层');
    const refOnly = { ...base, layers: [{ id: 'r', kind: 'ref' as const, ref }] };
    expect(FigProtoShape.safeParse(refOnly).success).toBe(true);
    expect(layerIssues(refOnly).join('|')).toContain('至少保留一个绘画图层');
  });
});
