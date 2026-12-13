// B8l · 逐点权重：多骨混合 / 平滑顺序 / 与量盒同源
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig.ts';
import { assertFig } from '../../contract/schema/fig-assert.ts';
import type { FigProto } from '../../contract/schema/fig.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import { measureFig } from '../../runtime/interpreters/fig.ts';
import { skinFramesOf, skinMeshOf, weightsAt } from '../../runtime/interpreters/fig-skin.ts';

const bones = [
  { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 10 },
  { id: 'arm', parent: 'root', x: 10, y: 0, ang: 0, len: 10 },
];

function protoOf(part: FigProto['parts'][number]): FigProto {
  return FigProtoShape.parse({
    kind: 'skin-test',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones,
    parts: [part],
  });
}

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
] as [number, number][];

function weighted(): FigProto {
  return protoOf({
    id: 'p',
    bone: 'root',
    binds: ['root', 'arm'],
    wts: [
      [{ bone: 'root', w: 1 }],
      [{ bone: 'root', w: 1 }],
      [{ bone: 'arm', w: 1 }],
      [{ bone: 'arm', w: 1 }],
    ],
    box: { x: 0, y: 0, w: 10, h: 10 },
    paint: { type: 'shape', fill: '#fff', points: square },
  });
}

describe('skinMeshOf · 逐点混合多根骨', () => {
  it('没有 pose 时就是静息点，权重不改外观', () => {
    const proto = weighted();
    const mesh = skinMeshOf(proto.parts[0]!, skinFramesOf(proto, {}), proto.unit ?? 1);
    expect(mesh?.points).toEqual(square);
  });

  it('arm 摆 90°：右半边跟着转，左半边留在 root', () => {
    const proto = weighted();
    const mesh = skinMeshOf(proto.parts[0]!, skinFramesOf(proto, { arm: 90 }), proto.unit ?? 1);
    // (10,0) 是 arm 的关节，转不转都在 (10,0)；(10,10) 绕关节转 90° 到 (0,0)。
    const points = mesh!.points;
    expect(points[0]).toEqual([0, 0]);
    expect(points[1]![0]).toBeCloseTo(10, 6);
    expect(points[1]![1]).toBeCloseTo(0, 6);
    expect(points[2]![0]).toBeCloseTo(0, 6);
    expect(points[2]![1]).toBeCloseTo(0, 6);
    expect(points[3]![1]).toBeCloseTo(-10, 6);
  });

  it('同一个点的两骨各半：位置是两次刚体变换的中点', () => {
    const proto = protoOf({
      id: 'p',
      bone: 'root',
      binds: ['root', 'arm'],
      wts: [[{ bone: 'root', w: 0.5 }, { bone: 'arm', w: 0.5 }]],
      box: { x: 10, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: [[10, 0], [20, 0], [20, 10]] },
    });
    const mesh = skinMeshOf(proto.parts[0]!, skinFramesOf(proto, { arm: 90 }), proto.unit ?? 1);
    // 该点静止世界 (10,0)：root 不动，arm 绕 (10,0) 转 90° 仍不动。
    expect(mesh?.points[0]).toEqual([10, 0]);
  });

  it('tension 在蒙皮之后平滑：点数量变多，但不再去查原始点权重', () => {
    const proto = weighted();
    const part = { ...proto.parts[0]!, paint: { ...proto.parts[0]!.paint, tension: 0.8 } } as FigProto['parts'][number];
    const mesh = skinMeshOf(part, skinFramesOf(proto, { arm: 90 }), 1);
    expect(mesh!.points.length).toBeGreaterThan(4);
    expect(mesh?.faces[0]?.loop.length).toBe(mesh?.points.length);
  });
});

describe('measure 与渲染吃同一份蒙皮点', () => {
  it('arm 摆 90° 后量盒跟着右边收进去', () => {
    const proto = weighted();
    const rest = measureFig(proto, {});
    const posed = measureFig(proto, { arm: 90 });
    expect(rest).toEqual({ x: 0, y: 0, w: 10, h: 10 });
    // 右边两点被转到 x=0/10 之间，最右仍是 10；上边从 10 收到 10（点 3 还在 10）。
    expect(posed.x).toBeCloseTo(0, 6);
    expect(posed.w).toBeCloseTo(10, 6);
  });
});

describe('weights 编辑', () => {
  it('整表替换时归一，并把权重骨并进 binds', () => {
    const proto = protoOf({
      id: 'p',
      bone: 'root',
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: square },
    });
    const next = editPartOf(proto, {
      k: 'weights',
      part: 'p',
      wts: [[{ bone: 'root', w: 3 }], null, [{ bone: 'root', w: 1 }], [{ bone: 'root', w: 1 }]],
    });
    const part = next.parts[0]!;
    expect(part.binds).toEqual(['root']);
    expect(weightsAt(part, 0)).toEqual([{ bone: 'root', w: 1 }]);
    expect(weightsAt(part, 1)).toEqual([]);
  });

  it('长度不等于点集 / 权重骨不存在：拒绝', () => {
    const proto = protoOf({
      id: 'p',
      bone: 'root',
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: square },
    });
    expect(() => editPartOf(proto, { k: 'weights', part: 'p', wts: [[{ bone: 'root', w: 1 }]] })).toThrow(/同长/);
    expect(() =>
      editPartOf(proto, {
        k: 'weights',
        part: 'p',
        wts: [[{ bone: 'ghost', w: 1 }], null, null, null],
      }),
    ).toThrow(/不存在/);
  });

  it('schema：多骨绑定但没有 wts 时拒绝（没有答案说每个点跟谁）', () => {
    const proto = FigProtoShape.parse({
      kind: 'skin-test',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      unit: 1,
      bones,
      parts: [
        {
          id: 'p',
          bone: 'root',
          binds: ['root', 'arm'],
          box: { x: 0, y: 0, w: 10, h: 10 },
          paint: { type: 'shape', fill: '#fff', points: square },
        },
      ],
    });
    const issues: string[] = [];
    assertFig(proto, { addIssue: (issue) => issues.push(issue.message) });
    expect(issues.some((message) => message.includes('多根绑定骨必须写 wts'))).toBe(true);
  });
});
