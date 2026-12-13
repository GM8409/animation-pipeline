// B8m · 归点视图 / 笔刷行 / 范围补丁 / 绑定基线
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig.ts';
import type { FigProto } from '../../contract/schema/fig.ts';
import { applyWeightRow, brushIndicesAt, hasResettableWeights, multiRangeOf, rangeCountOf, rangePatchesOf, weightStatusOf, weightViewOf } from '../../runtime/interpreters/fig-weight.ts';
import { bindPartOf } from '../../runtime/interpreters/fig-struct.ts';
import { figEdit } from '../../runtime/interpreters/fig.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
] as [number, number][];

const bones = [
  { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 10, wtR: 0.25 },
  { id: 'arm', parent: 'root', x: 10, y: 0, ang: 0, len: 10, wtR: 0.2 },
];

function protoOf(part: FigProto['parts'][number]): FigProto {
  return FigProtoShape.parse({
    kind: 'weight-test',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    unit: 1,
    bones,
    parts: [part],
  });
}

function mixed(): FigProto {
  return protoOf({
    id: 'p',
    bone: 'root',
    binds: ['root', 'arm'],
    wts: [
      [{ bone: 'root', w: 1 }],
      [{ bone: 'root', w: 0.5 }, { bone: 'arm', w: 0.5 }],
      null,
      [{ bone: 'root', w: 1 }],
    ],
    box: { x: 0, y: 0, w: 10, h: 10 },
    paint: { type: 'shape', fill: '#fff', points: square },
  });
}

describe('weightViewOf · 选中骨可显示 / 可写的点', () => {
  it('点状态只由 wts 推导：off / one / multi 与统计', () => {
    const view = weightViewOf(mixed(), 'arm');
    expect(view.total).toBe(4);
    expect(view).toMatchObject({ one: 2, multi: 1, off: 1 });
    expect(view.parts[0]!.points.map((point) => point.state)).toEqual(['one', 'multi', 'off', 'one']);
  });

  it('关系里不含选中骨就不显示：选 arm 不显示只绑 root 的部件', () => {
    const onlyRoot = protoOf({
      id: 'p',
      bone: 'root',
      binds: ['root'],
      wts: [[{ bone: 'root', w: 1 }], null, null, null],
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: square },
    });
    expect(weightViewOf(onlyRoot, 'arm').parts).toHaveLength(0);
  });

  it('层隐藏时不显示', () => {
    const hidden = { ...mixed(), layers: [{ id: 'l', visible: false }] } as FigProto;
    expect(weightViewOf(hidden, 'root').parts).toHaveLength(0);
  });
});

describe('笔刷行与命中', () => {
  it('add 把选中骨顶到 1，其余按比例归一；remove 摘掉该骨', () => {
    expect(applyWeightRow([{ bone: 'root', w: 1 }], 'arm', 'add')).toEqual([
      { bone: 'root', w: 0.5 },
      { bone: 'arm', w: 0.5 },
    ]);
    expect(applyWeightRow([{ bone: 'root', w: 0.5 }, { bone: 'arm', w: 0.5 }], 'arm', 'remove')).toEqual([{ bone: 'root', w: 1 }]);
    expect(applyWeightRow([{ bone: 'arm', w: 1 }], 'arm', 'zero')).toBeNull();
  });

  it('半径内取点，半径外吸附 2R 内最近点', () => {
    const points = [{ x: 0, y: 0 }, { x: 5, y: 0 }];
    expect(brushIndicesAt(points, 0.2, 0.1, 1)).toEqual([0]);
    expect(brushIndicesAt(points, 3, 0, 1)).toEqual([1]);
    expect(brushIndicesAt(points, 30, 0, 1)).toEqual([]);
  });
});

describe('范围补丁 / 批量写权重', () => {
  it('wtR 只改半径内该骨，半径外摘掉；补丁可直接交 weightsAll', () => {
    const patch = rangePatchesOf(mixed(), 'arm');
    expect(patch).toHaveLength(1);
    expect(patch[0]!.part).toBe('p');
    expect(patch[0]!.wts[1]?.some((weight) => weight.bone === 'arm')).toBe(true);
    const next = editPartOf(mixed(), { k: 'weightsAll', edits: patch });
    expect(next.parts[0]!.wts?.[1]?.some((weight) => weight.bone === 'arm')).toBe(true);
  });
});

describe('绑定基线', () => {
  it('解绑后再绑新骨：同时铺全刚体 wts，不等第一次刷权重', () => {
    const base = protoOf({
      id: 'p',
      bone: 'root',
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: square },
    });
    const free = bindPartOf(base, 'p', null).proto;
    const next = bindPartOf(free, 'p', 'arm').proto.parts[0]!;
    expect(next.binds).toEqual(['arm']);
    expect(next.wts).toEqual(square.map(() => [{ bone: 'arm', w: 1 }]));
  });

  it('解绑清掉关系与权重', () => {
    const next = bindPartOf(mixed(), 'p', null).proto.parts[0]!;
    expect(next.binds).toBeUndefined();
    expect(next.wts).toBeUndefined();
  });
});

describe('范围计数与重置权重', () => {
  it('半径内点数只算可见、含该骨的部件', () => {
    const proto = mixed();
    expect(rangeCountOf(proto, 'root')).toBe(2);
    expect(rangeCountOf(proto, 'arm')).toBe(1);
  });

  it('从没刷过权重的部件：范围补丁也能铺出第一笔（不是只改已有 wts）', () => {
    const base = protoOf({
      id: 'p',
      bone: 'root',
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: square },
    });
    const patches = rangePatchesOf(base, 'root');
    expect(patches).toHaveLength(1);
    expect(patches[0]!.wts[0]?.some((weight) => weight.bone === 'root')).toBe(true);
    expect(patches[0]!.binds).toEqual(['root']);
  });

  it('多骨半径计数按点去重：root 与 arm 重叠的那一点只算一次', () => {
    const proto = mixed();
    expect(multiRangeOf(proto, ['root', 'arm']).count).toBe(2);
    expect(multiRangeOf(proto, ['root', 'arm', 'missing']).targets).toBe(2);
  });

  it('多骨范围补丁逐骨递推：重叠点两根骨同时有权重，仍交一次 weightsAll', () => {
    const patches = multiRangeOf(mixed(), ['root', 'arm']).patches;
    expect(patches).toHaveLength(1);
    const overlap = patches[0]!.wts[1]!;
    expect(overlap.map((weight) => weight.bone).sort()).toEqual(['arm', 'root']);
    const next = editPartOf(mixed(), { k: 'weightsAll', edits: patches });
    expect(next.parts[0]!.wts?.[1]?.map((weight) => weight.bone).sort()).toEqual(['arm', 'root']);
  });

  it('批量写半径：每根骨的 wtR 一次落盘', () => {
    const out = figEdit(mixed(), { k: 'wtRAll', bones: ['root', 'arm'], wtR: 0.4 }).proto;
    expect(out.bones.map((bone) => bone.wtR)).toEqual([0.4, 0.4]);
  });

  it('等权基线不算可重置，混合权重才算', () => {
    expect(hasResettableWeights(mixed())).toBe(true);
    const rigid = protoOf({
      id: 'p',
      bone: 'root',
      binds: ['root', 'arm'],
      wts: square.map(() => [{ bone: 'root', w: 0.5 }, { bone: 'arm', w: 0.5 }]),
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', fill: '#fff', points: square },
    });
    const clean: FigProto = { ...rigid, bones: rigid.bones.map(({ wtR: _drop, ...bone }) => bone) };
    expect(hasResettableWeights(clean)).toBe(false);
    const mixedLet = { ...clean, parts: mixed().parts };
    expect(hasResettableWeights(mixedLet)).toBe(true);
  });

  it('重置权重：半径归零、binds 铺 1/N、无 binds 删表', () => {
    const proto = mixed();
    const loose: FigProto = {
      ...proto,
      parts: [...proto.parts, {
        id: 'loose',
        bone: 'root',
        wts: [[{ bone: 'root', w: 1 }]],
        box: { x: 0, y: 0, w: 10, h: 10 },
        paint: { type: 'shape', fill: '#fff', points: square },
      }],
    };
    const out = editPartOf(loose, { k: 'weightsReset' });
    expect(out.bones.every((bone) => bone.wtR === undefined)).toBe(true);
    expect(out.parts[0]!.wts).toEqual(square.map(() => [{ bone: 'root', w: 0.5 }, { bone: 'arm', w: 0.5 }]));
    expect(out.parts[1]!.wts).toBeUndefined();
    expect(hasResettableWeights(out)).toBe(false);
  });
});

describe('整件权重状态（draw 的「点状态」）', () => {
  it('只挂一根骨 = 单骨；挂两根 = 混合；全 null = 无权重', () => {
    const one = protoOf({ id: 'p', bone: 'root', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', points: square } });
    expect(weightStatusOf(one, 'p')).toBe('one');
    expect(weightStatusOf(mixed(), 'p')).toBe('multi');

    const none = protoOf({ id: 'p', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', points: square } });
    expect(weightStatusOf(none, 'p')).toBe('none');
    expect(weightStatusOf(none, 'missing')).toBe('none');
  });

  it('每个点各挂不同的一根骨，仍算混合', () => {
    const split = protoOf({
      id: 'p',
      wts: [
        [{ bone: 'root', w: 1 }],
        [{ bone: 'root', w: 1 }],
        [{ bone: 'arm', w: 1 }],
        [{ bone: 'arm', w: 1 }],
      ],
      box: { x: 0, y: 0, w: 10, h: 10 },
      paint: { type: 'shape', points: square },
    });
    expect(weightStatusOf(split, 'p')).toBe('multi');
  });
});
