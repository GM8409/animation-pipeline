// B8n · 对象态组合 / 解组（draw 的 `groupSelection` / `ungroupSelection`）
//
// 只证明语义：同层约束、成员顺序、旧组合摘出、解组选择收敛、删件清理、
// 以及组合成员的选择集展开；不测按钮坐标。
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig';
import { assertFig } from '../../contract/schema/fig-assert';
import type { FigProto } from '../../contract/schema/fig';
import { figEdit } from '../../runtime/interpreters/fig';
import { expandGroupIdsOf, groupOfPart } from '../../runtime/interpreters/layer-groups';

const base = (): FigProto => FigProtoShape.parse({
  kind: 'g', engine: 'fig',
  layers: [
    { id: 'l1', name: '层一' },
    { id: 'l2', name: '层二' },
  ],
  bones: [],
  parts: [
    { id: 'a', layer: 'l1', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'b', layer: 'l1', box: { x: 20, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'c', layer: 'l2', box: { x: 40, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
    { id: 'd', layer: 'l1', box: { x: 60, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } },
  ],
});

const groupOf = (proto: FigProto): readonly string[] =>
  proto.layers?.flatMap((layer) => layer.groups ?? []).map((item) => item.shapeIds.join(',')) ?? [];

const issuesOf = (proto: FigProto): number => {
  const issues: unknown[] = [];
  assertFig(proto, { addIssue: (issue) => issues.push(issue) });
  return issues.length;
};

describe('组合（draw 的 `groupSelection`）', () => {
  it('同层两件成组：成员按层内 parts 顺序，落盘仍过 schema', () => {
    const out = figEdit(base(), { k: 'group', parts: ['b', 'a'] });
    expect(out.proto.layers?.[0]?.groups).toEqual([{ id: 'group1', name: '组合 1', shapeIds: ['a', 'b'] }]);
    expect(out.select).toEqual(['a', 'b']);
    expect(FigProtoShape.safeParse(out.proto).success).toBe(true);
  });

  it('跨层拒绝：不把两个层的人塞进一个组', () => {
    expect(() => figEdit(base(), { k: 'group', parts: ['a', 'c'] })).toThrow(/同一图层/);
  });

  it('锁定层拒绝', () => {
    const locked = { ...base(), layers: [{ id: 'l1', name: '层一', locked: true }, { id: 'l2', name: '层二' }] };
    expect(() => figEdit(locked, { k: 'group', parts: ['a', 'b'] })).toThrow(/锁定/);
  });

  it('旧组合成员被重新组合：旧组不足 2 人自动解散，只留新组', () => {
    const first = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    const out = figEdit(first, { k: 'group', parts: ['b', 'd'] });
    expect(groupOf(out.proto)).toEqual(['b,d']);
    expect(groupOfPart(out.proto, 'a')).toBeNull();
    expect(out.proto.layers?.[0]?.groups?.[0]?.name).toBe('组合 1');
  });

  it('组内成员 + 未成组实例：可以重新组合，旧组解散后名字复用「组合 1」', () => {
    const first = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    const out = figEdit(first, { k: 'group', parts: ['a', 'd'] });
    expect(groupOf(out.proto)).toEqual(['a,d']);
    expect(out.proto.layers?.[0]?.groups?.[0]?.name).toBe('组合 1');
    expect(groupOfPart(out.proto, 'b')).toBeNull();
  });

  it('删掉组内一件：组合自动解散，剩下一件不背死组', () => {
    const grouped = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    const out = figEdit(grouped, { k: 'partDelete', part: 'a' }).proto;
    expect(groupOf(out)).toEqual([]);
    expect(FigProtoShape.safeParse(out).success).toBe(true);
  });
});

describe('解组（draw 的 `ungroupSelection`）', () => {
  it('删组不删成员，选择收敛到每组第一个成员', () => {
    const grouped = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    const out = figEdit(grouped, { k: 'ungroup', parts: ['b'] });
    expect(groupOf(out.proto)).toEqual([]);
    expect(out.proto.layers?.[0]?.groups).toBeUndefined();
    expect(out.select).toEqual(['a']);
    expect(out.proto.parts.map((part) => part.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('选中件不在任何组合里：明确拒绝，不静默成功', () => {
    expect(() => figEdit(base(), { k: 'ungroup', parts: ['a'] })).toThrow(/不在任何组合/);
  });

  it('部分在组里、部分不在：整批拒绝（draw 的「不都在组合里」）', () => {
    const grouped = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    expect(() => figEdit(grouped, { k: 'ungroup', parts: ['a', 'd'] })).toThrow(/不都在组合里/);
    expect(groupOf(grouped)).toEqual(['a,b']);
  });

  it('两组成员全选中：两个组一起解，选择收敛到每组第一成员', () => {
    const withE = FigProtoShape.parse({
      ...base(),
      parts: [...base().parts, { id: 'e', layer: 'l1', box: { x: 80, y: 0, w: 10, h: 10 }, paint: { type: 'shape' } }],
    });
    const one = figEdit(withE, { k: 'group', parts: ['a', 'b'] }).proto;
    const two = figEdit(one, { k: 'group', parts: ['d', 'e'] }).proto;
    const out = figEdit(two, { k: 'ungroup', parts: ['a', 'd'] });
    expect(groupOf(out.proto)).toEqual([]);
    expect(out.select).toEqual(['a', 'd']);
    expect(out.proto.parts.map((part) => part.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('组合成员的选择集展开', () => {
  it('点任一成员，展开成整组；不在组里的保持原样', () => {
    const grouped = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    expect(expandGroupIdsOf(grouped, ['b'])).toEqual(['b', 'a']);
    expect(expandGroupIdsOf(grouped, ['c'])).toEqual(['c']);
  });
});

describe('组合的 schema 守卫', () => {
  it('成员不在本层 / 同时属于两个组：schema 拒', () => {
    const badLayer = FigProtoShape.safeParse({
      ...base(),
      layers: [{ id: 'l1', name: '层一', groups: [{ id: 'g1', name: '组合 1', shapeIds: ['a', 'c'] }] }, { id: 'l2', name: '层二' }],
    });
    expect(badLayer.success).toBe(true);
    expect(issuesOf(badLayer.data!)).toBeGreaterThan(0);
    const twice = FigProtoShape.safeParse({
      ...base(),
      layers: [{
        id: 'l1', name: '层一', groups: [
          { id: 'g1', name: '组合 1', shapeIds: ['a', 'b'] },
          { id: 'g2', name: '组合 2', shapeIds: ['a', 'd'] },
        ],
      }, { id: 'l2', name: '层二' }],
    });
    expect(twice.success).toBe(true);
    expect(issuesOf(twice.data!)).toBeGreaterThan(0);
  });

  it('组合里的部件不能直接换层：先解组', () => {
    const grouped = figEdit(base(), { k: 'group', parts: ['a', 'b'] }).proto;
    expect(() => figEdit(grouped, { k: 'partLayer', part: 'a', layer: 'l2' })).toThrow(/先解组/);
  });
});
