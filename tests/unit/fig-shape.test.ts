// B8j · 几何实例：点集 / 面 / 洞 / 平滑 / 盒派生
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig.ts';
import type { FigProto, Part } from '../../contract/schema/fig.ts';
import { PrototypeSchema } from '../../contract/schema/prototype.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import { partPointsInSpaceOf, skinFramesOf } from '../../runtime/interpreters/fig-skin.ts';
import { bindPartOf } from '../../runtime/interpreters/fig-struct.ts';
import { meshBoxOf, shapeMeshOf, shapePointsOf } from '../../runtime/interpreters/fig-shape.ts';

const bones = [
  { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
  { id: 'b', parent: 'root', x: 10, y: 0, ang: 90, len: 0 },
];

function partOf(paint: Part['paint'], box: Part['box'] = { x: 0, y: 0, w: 10, h: 10 }): Part {
  return { id: 'p', bone: 'root', box, paint };
}

function protoOf(part: Part, bonesIn: FigProto['bones'] = bones): FigProto {
  return FigProtoShape.parse({
    kind: 'mesh-test',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones: bonesIn,
    parts: [part],
  });
}

const square = {
  type: 'shape' as const,
  fill: '#fff',
  points: [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ] as [number, number][],
};

describe('shapeMeshOf · 点集是几何权威', () => {
  it('显式四点、不写 faces：自动一个闭合面', () => {
    const mesh = shapeMeshOf(partOf(square));
    expect(mesh?.points).toEqual(square.points);
    expect(mesh?.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
    expect(mesh?.wires).toEqual([]);
  });

  it('紧凑写法 box+radius 也展开成点，且包围盒仍是 box', () => {
    const part = partOf({ type: 'shape', fill: '#fff', radius: 5 });
    const mesh = shapeMeshOf(part);
    expect(mesh?.points.length).toBeGreaterThan(4);
    expect(meshBoxOf(mesh!.points)).toEqual({ x: 0, y: 0, w: 10, h: 10 });
  });

  it('洞环原样保留，面/洞都是点索引', () => {
    const part = partOf({
      type: 'shape',
      fill: '#fff',
      points: [
        [0, 0],
        [20, 0],
        [20, 20],
        [0, 20],
        [5, 5],
        [15, 5],
        [15, 15],
        [5, 15],
      ],
      faces: [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }],
    }, { x: 0, y: 0, w: 20, h: 20 });
    const face = shapeMeshOf(part)?.faces[0];
    expect(face?.loop).toEqual([0, 1, 2, 3]);
    expect(face?.holes).toEqual([[4, 5, 6, 7]]);
  });

  it('tension 只在渲染期加密点，不回写 proto', () => {
    const proto = protoOf(partOf({ ...square, tension: 0.8 }));
    const before = JSON.stringify(proto);
    const mesh = shapeMeshOf(proto.parts[0]!);
    expect(mesh?.points.length).toBeGreaterThan(4);
    expect(mesh?.faces[0]?.loop.length).toBeGreaterThan(4);
    expect(JSON.stringify(proto)).toBe(before);
  });

  it('只有 wires 时不自动生成面', () => {
    const part = partOf({
      type: 'shape',
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      wires: [[0, 1], [1, 2]],
    });
    expect(shapeMeshOf(part)?.faces).toEqual([]);
    expect(shapeMeshOf(part)?.wires).toEqual([[0, 1], [1, 2]]);
  });

  it('text 没有 mesh，量的是盒四角', () => {
    const part = partOf({ type: 'text', text: 'x', fontSize: 12 });
    expect(shapeMeshOf(part)).toBeNull();
    expect(shapePointsOf(part)).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
  });
});

describe('盒编辑 / 换绑 · 点集跟着走', () => {
  it('改 box：显式点集按旧盒 → 新盒仿射缩放', () => {
    const proto = protoOf(partOf(square));
    const next = editPartOf(proto, { k: 'box', part: 'p', box: { x: 10, y: 20, w: 20, h: 40 } });
    const paint = next.parts[0]!.paint;
    if (paint.type !== 'shape') throw new Error('画法变了');
    expect(paint.points).toEqual([
      [10, 20],
      [30, 20],
      [30, 60],
      [10, 60],
    ]);
    expect(next.parts[0]!.box).toEqual({ x: 10, y: 20, w: 20, h: 40 });
    expect(() => FigProtoShape.parse(next)).not.toThrow();
  });

  it('新建矩形：四角四点 + 一个面，绑到指定骨', () => {
    const proto = protoOf(partOf(square));
    const next = editPartOf(proto, { k: 'partAdd', id: 'part2', box: { x: 20, y: 0, w: 30, h: 40 }, bone: 'b' });
    const added = next.parts[1]!;
    expect(added.id).toBe('part2');
    expect(added.bone).toBe('b');
    // 新部件落在默认层，且这份 proto 从此有可落盘的 layers（不是只在前端假树）
    expect(added.layer).toBe('layer1');
    expect(next.layers).toEqual([{ id: 'layer1', name: '图层 1' }]);
    // 旧 proto 的老部件也要补层，否则写回时 assertLayers 会报“缺 layer”
    expect(next.parts[0]!.layer).toBe('layer1');
    expect(added.paint.type).toBe('shape');
    if (added.paint.type !== 'shape') throw new Error('画法变了');
    expect(added.paint.points).toEqual([
      [20, 0],
      [50, 0],
      [50, 40],
      [20, 40],
    ]);
    expect(added.paint.faces).toEqual([{ loop: [0, 1, 2, 3] }]);
    expect(() => FigProtoShape.parse(next)).not.toThrow();
  });

  it('新建矩形可指定当前层；旧部件补到第一层', () => {
    const proto = FigProtoShape.parse({
      kind: 'mesh-test',
      engine: 'fig',
      unit: 1,
      bones,
      layers: [{ id: 'back' }, { id: 'front' }],
      parts: [partOf(square)],
    });
    const next = editPartOf(proto, { k: 'partAdd', id: 'part2', box: { x: 20, y: 0, w: 30, h: 40 }, bone: 'b', layer: 'front' });
    expect(next.parts[0]!.layer).toBe('back');
    expect(next.parts[1]!.layer).toBe('front');
  });

  it('新建线：给点集和 wires 就照用，不给面、填色为空，盒按点算', () => {
    const proto = protoOf(partOf(square));
    const next = editPartOf(proto, {
      k: 'partAdd',
      id: 'line1',
      points: [[0, 0], [50, 0], [100, 10]],
      wires: [[0, 1], [1, 2]],
      box: { x: 0, y: 0, w: 100, h: 10 },
      fill: null,
      bone: null,
    });
    const added = next.parts[1]!;
    if (added.paint.type !== 'shape') throw new Error('画法变了');
    expect(added.paint.points).toHaveLength(3);
    expect(added.paint.wires).toEqual([[0, 1], [1, 2]]);
    expect(added.paint.faces).toBeUndefined();
    expect(added.paint.fill).toBeUndefined();
    expect(added.box).toEqual({ x: 0, y: 0, w: 100, h: 10 });
    expect(() => FigProtoShape.parse(next)).not.toThrow();
  });

  it('新建矩形：id 重复 / 骨不存在都拒', () => {
    const proto = protoOf(partOf(square));
    expect(() => editPartOf(proto, { k: 'partAdd', id: 'p', box: { x: 0, y: 0, w: 10, h: 10 }, bone: null })).toThrow('已经存在');
    expect(() => editPartOf(proto, { k: 'partAdd', id: 'part2', box: { x: 0, y: 0, w: 10, h: 10 }, bone: 'nope' })).toThrow('没有骨');
  });

  it('换父/解绑：只改关系，点集 / box 原样、画面世界坐标不动', () => {
    const proto = protoOf(partOf(square));
    const before = proto.parts[0]!;
    const beforeWorld = partPointsInSpaceOf(before, skinFramesOf(proto, undefined), proto.unit ?? 1).map(([x, y]) => [x, y]);

    // 换骨要先解绑（单骨口径）：解绑 / 再绑都不改几何（2026-12-18 绑定脱钩）
    const { proto: next } = bindPartOf(bindPartOf(proto, 'p', null).proto, 'p', 'b');
    const after = next.parts[0]!;
    const afterWorld = partPointsInSpaceOf(after, skinFramesOf(next, undefined), next.unit ?? 1).map(([x, y]) => [x, y]);

    const round = (points: number[][]): number[][] => points.map(([x, y]) => [Number(x!.toFixed(6)), Number(y!.toFixed(6))]);
    expect(round(afterWorld)).toEqual(round(beforeWorld));
    expect(after.box).toEqual(before.box);
    if (after.paint.type === 'shape' && before.paint.type === 'shape') {
      expect(after.paint.points).toEqual(before.paint.points);
    }
    expect(() => FigProtoShape.parse(next)).not.toThrow();
  });
});

describe('schema · 几何口径不许含糊', () => {
  const reject = (paint: Part['paint'], box: Part['box'] = { x: 0, y: 0, w: 10, h: 10 }): string => {
    const result = PrototypeSchema.safeParse({ kind: 'bad', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }], unit: 1, bones, parts: [{ id: 'p', box, paint }] });
    if (result.success) throw new Error('本该失败，却过了校验');
    return result.error.issues.map((issue) => issue.message).join(' | ');
  };

  it('points 与 radius 互斥：圆角应写进点', () => {
    expect(reject({ ...square, radius: 2 })).toContain('不再叠 radius');
  });

  it('points 与 path 互斥：两种几何来源只能选一个', () => {
    expect(reject({ ...square, path: 'M0 0 L1 1' })).toContain('不能同时出现');
  });

  it('faces 没有 points 就没有可索引的点', () => {
    expect(reject({ type: 'shape', faces: [{ loop: [0, 1, 2] }] })).toContain('需要 points');
  });

  it('box 必须等于 points 的包围盒', () => {
    expect(reject(square, { x: 1, y: 0, w: 10, h: 10 })).toContain('box 必须等于 points 的包围盒');
  });

  it('面索引越界要指到具体位置', () => {
    expect(reject({ ...square, faces: [{ loop: [0, 1, 9] }] })).toContain('点索引 9 越界');
  });
});
