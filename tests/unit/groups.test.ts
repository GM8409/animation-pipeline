// B8c0 · 组：抄 `E:\github\anim\tests\studio\test_shape_ops.py::test_group_selects_whole_group_and_ungroup`
// 与 `test_objsel.py::test_group_move_keeps_relative_offsets` 的断言。
//
// 守的两条：
//   1. 组是**持久数据**（`clip.groups`），不是"框选一下"的临时状态；
//   2. 组的作用在**选择**这一层：对象态点一个成员 = 选中整组，编辑态不展开。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { GroupError, groupSelection, pruneGroups, ungroupSelection } from '../../host/app/patch-groups';
import { shiftInstances } from '../../host/app/patch';
import { EMPTY, expandGroups, selectGrouped } from '../../host/paint/session';
import type { Selection } from '../../host/paint/session';

const clipOf = (ids: readonly string[]): Clip =>
  ClipSchema.parse({
    id: 'c',
    duration: 2,
    entry: [],
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors: ids.map((id, i) => ({
      bid: `b${i + 1}`,
      id,
      action: 'appear',
      at: i * 0.1,
      dur: 0.1,
      params: { proto: 'card', x: i * 100, y: 0 },
    })),
  });

const tableOf = (clip: Clip): ReadonlyMap<string, readonly string[]> => {
  const out = new Map<string, readonly string[]>();
  for (const group of clip.groups ?? []) for (const id of group.ids) out.set(id, group.ids);
  return out;
};

describe('建组 = 持久数据（test_group_selects_whole_group_and_ungroup）', () => {
  it('两个实例建组：groups 一条，ids 就是这两个，名字「组合 1」', () => {
    const next = groupSelection(clipOf(['A', 'B', 'C']), ['B', 'A']);
    expect(next.groups).toHaveLength(1);
    expect([...(next.groups?.[0]?.ids ?? [])].sort()).toEqual(['A', 'B']);
    expect(next.groups?.[0]?.name).toBe('组合 1');
    expect(next.groups?.[0]?.id).toBe('g1');
  });

  it('建组后选择集仍是整组：对象态点任一成员 = 两个都选中', () => {
    const next = groupSelection(clipOf(['A', 'B', 'C']), ['A', 'B']);
    const table = tableOf(next);
    expect(expandGroups('object', ['A'], table)).toEqual(['A', 'B']);
    expect(selectGrouped('B', EMPTY, false, 'object', table).shapes).toEqual(['A', 'B']);
  });

  it('编辑态不展开：draw 的"编辑态仍按单个实例进入"', () => {
    const table = tableOf(groupSelection(clipOf(['A', 'B']), ['A', 'B']));
    expect(expandGroups('edit', ['A'], table)).toEqual(['A']);
  });

  it('解组：组的表整个消失（draw 断言 `groups == []`）', () => {
    const grouped = groupSelection(clipOf(['A', 'B']), ['A', 'B']);
    expect(ungroupSelection(grouped, ['A']).groups).toBeUndefined();
  });

  it('一个实例不能建组', () => {
    expect(() => groupSelection(clipOf(['A', 'B']), ['A'])).toThrow(GroupError);
    expect(() => groupSelection(clipOf(['A', 'B']), ['A', 'A'])).toThrow(/至少需要两个/);
  });
});

describe('重新建组先从旧组摘人（objects.js:233-236）', () => {
  it('A,B 成组后再 A,C 成组：旧组只剩 B 一个 → 解散，只留新组', () => {
    const first = groupSelection(clipOf(['A', 'B', 'C']), ['A', 'B']);
    const second = groupSelection(first, ['A', 'C']);
    expect(second.groups).toHaveLength(1);
    expect([...(second.groups?.[0]?.ids ?? [])].sort()).toEqual(['A', 'C']);
    expect(second.groups?.[0]?.name).toBe('组合 1');
  });

  it('旧组还剩两个以上就保留（A,B,C,D 成组后再把 A,B 拎出来）', () => {
    const first = groupSelection(clipOf(['A', 'B', 'C', 'D']), ['A', 'B', 'C', 'D']);
    const second = groupSelection(first, ['A', 'B']);
    expect(second.groups).toHaveLength(2);
    const kept = second.groups?.find((group) => group.name !== '组合 1' || group.ids.includes('C'));
    expect([...(kept?.ids ?? [])].sort()).toEqual(['C', 'D']);
  });

  it('一个人重新建组直接拒（不偷偷把旧组拆成 1 人组）', () => {
    const first = groupSelection(clipOf(['A', 'B', 'C']), ['A', 'B', 'C']);
    expect(() => groupSelection(first, ['C'])).toThrow(GroupError);
  });
});

describe('清理：成员不足两个的组自己消失（pruneLayerGroups）', () => {
  it('删掉一个成员后组解散', () => {
    const grouped = groupSelection(clipOf(['A', 'B']), ['A', 'B']);
    const without = { ...grouped, behaviors: grouped.behaviors.filter((behavior) => behavior.id !== 'A') };
    expect(pruneGroups(without).groups).toBeUndefined();
  });

  it('没有组时原样返回（不制造空表）', () => {
    const clip = clipOf(['A', 'B']);
    expect(pruneGroups(clip)).toBe(clip);
  });
});

describe('组移动保相对偏移（test_group_move_keeps_relative_offsets）', () => {
  it('整组平移：两个实例各走同样距离，相对位置不变', () => {
    const clip = groupSelection(clipOf(['A', 'B']), ['A', 'B']);
    const ids = clip.groups?.[0]?.ids ?? [];
    const xs = (list: readonly { params: unknown }[]): number[] =>
      list.map((behavior) => (behavior.params as { x: number }).x);
    const before = xs(clip.behaviors);
    const next = shiftInstances(clip, ids, { dx: 10, dy: -5 });
    const after = xs(next.behaviors);
    expect((after[1] ?? NaN) - (after[0] ?? NaN)).toBe((before[1] ?? NaN) - (before[0] ?? NaN));
    expect(after[0]).toBe((before[0] ?? NaN) + 10);
  });
});

describe('schema 挡住文件里不该有的组', () => {
  const withGroups = (groups: unknown) =>
    ClipSchema.safeParse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
      behaviors: [{ bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params: { proto: 'card' } }],
      groups,
    });

  it('一人组不收', () => {
    const result = withGroups([{ id: 'g1', name: '组合 1', ids: ['A'] }]);
    expect(result.success).toBe(false);
  });

  it('成员不在本段不收', () => {
    const result = withGroups([{ id: 'g1', name: '组合 1', ids: ['A', 'Z'] }]);
    expect(result.success).toBe(false);
  });

  it('组 id 重复不收', () => {
    const clip = clipOf(['A', 'B']);
    const result = ClipSchema.safeParse({
      ...clip,
      groups: [
        { id: 'g1', name: '组合 1', ids: ['A', 'B'] },
        { id: 'g1', name: '组合 2', ids: ['A', 'B'] },
      ],
    });
    expect(result.success).toBe(false);
  });
});

describe('选中语义：Shift 对整组是"加整组 / 减整组"', () => {
  const table = tableOf(groupSelection(clipOf(['A', 'B', 'C']), ['A', 'B']));

  it('Shift 点成员：整组加入', () => {
    const prev: Selection = { shapes: ['C'], bones: [] };
    expect(selectGrouped('A', prev, true, 'object', table).shapes).toEqual(['C', 'A', 'B']);
  });

  it('整组都在时 Shift 点成员：整组移除', () => {
    const prev: Selection = { shapes: ['C', 'A', 'B'], bones: [] };
    expect(selectGrouped('A', prev, true, 'object', table).shapes).toEqual(['C']);
  });

  it('点空白仍清空', () => {
    const prev: Selection = { shapes: ['A', 'B'], bones: [] };
    expect(selectGrouped(null, prev, false, 'object', table)).toEqual(EMPTY);
  });
});
