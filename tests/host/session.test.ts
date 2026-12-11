// B6a · 三态与选中：纯函数，不需要 DOM
//
// 这些用例只断言"语义"，不碰指针——draw 的口径是"选中是语义、指针是交互"（R10 / R11），
// 指针那一半留给 `tests/integration/island.test.ts` 的 hitAll / overlay 两条。
import { describe, expect, it } from 'vitest';
import type { InstanceView, Material } from '../../contract/types.ts';
import { boxSelect, boneFocus, hasBones, nextMode, select, visibleIn } from '../../host/app/session.ts';
import { EMPTY } from '../../host/app/session.ts';

const mat = (names: readonly string[]): Material =>
  ({ kind: 't', actions: names.map((name) => ({ name })) }) as unknown as Material;

const view = (id: string, proto: string): InstanceView => ({ id, proto }) as unknown as InstanceView;

const materials = new Map<string, Material>([
  ['fig', mat(['appear', 'move', 'pose:root', 'pose:arm'])],
  ['plain', mat(['appear', 'move'])],
]);

const views = [view('A', 'fig'), view('B', 'plain'), view('C', 'fig')];

describe('boneFocus（B8c1）', () => {
  it('有对象态选中就用它', () => {
    expect(boneFocus({ shapes: ['A'], bones: [{ instance: 'C', bone: 'root' }] })).toEqual(['A']);
  });

  it('没有对象态选中就回退到"骨属于谁"：选骨不改 shapes，聚焦不能因此丢掉', () => {
    expect(boneFocus({ shapes: [], bones: [{ instance: 'C', bone: 'root' }] })).toEqual(['C']);
  });

  it('同一实例的多根骨不重复（Set 去重后顺序按首次出现）', () => {
    expect(
      boneFocus({
        shapes: [],
        bones: [
          { instance: 'C', bone: 'root' },
          { instance: 'A', bone: 'root' },
          { instance: 'C', bone: 'arm' },
        ],
      }),
    ).toEqual(['C', 'A']);
  });

  it('全空就是空：调用方据此"画全部骨"', () => {
    expect(boneFocus(EMPTY)).toEqual([]);
  });
});

describe('hasBones', () => {
  it('看动作表，不看 proto 的私有字段：有 pose:<骨> 才算有骨', () => {
    expect(hasBones(materials.get('fig')!)).toBe(true);
    expect(hasBones(materials.get('plain')!)).toBe(false);
  });
});

describe('visibleIn', () => {
  it('对象态不限制（返回 null，调用方不用建 Set）', () => {
    expect(visibleIn('object', EMPTY, views, materials)).toBe(null);
  });

  it('编辑态也是全部：挡中间帧靠 D11，不靠"把邻居藏起来"', () => {
    expect(visibleIn('edit', EMPTY, views, materials)).toBe(null);
    // 选中谁不影响可见面——摆位时要看得见旁边的文案与邻居
    expect(visibleIn('edit', { shapes: ['B'], bones: [] }, views, materials)).toBe(null);
  });

  it('骨架态：只显示有骨的实例，非 fig 的不进集合', () => {
    const only = visibleIn('skeleton', EMPTY, views, materials);
    expect([...(only ?? [])].sort()).toEqual(['A', 'C']);
  });
});

describe('select', () => {
  it('单选替换（不累积）', () => {
    const a = select('A', EMPTY);
    const b = select('B', a);
    expect(b.shapes).toEqual(['B']);
  });

  it('Shift 加选再点一次是移除', () => {
    const a = select('A', EMPTY);
    const ab = select('B', a, true);
    expect(ab.shapes).toEqual(['A', 'B']);
    expect(select('A', ab, true).shapes).toEqual(['B']);
  });

  it('点空白清空；Shift + 空白保留（下一次点击才是意图）', () => {
    const a = select('A', EMPTY);
    expect(select(null, a).shapes).toEqual([]);
    expect(select(null, a, true).shapes).toEqual(['A']);
  });
});

describe('boxSelect', () => {
  const boxes = [
    { id: 'A', box: { x: 0, y: 0, w: 10, h: 10 } },
    { id: 'B', box: { x: 20, y: 0, w: 10, h: 10 } },
    { id: 'C', box: { x: 5, y: 5, w: 10, h: 10 } },
  ];

  it('盒相交就选中；只擦到边线不算（半开区间）', () => {
    expect(boxSelect({ x: 9, y: 0, w: 2, h: 2 }, boxes)).toEqual(['A']);
    // 左边界正好压在 A 的右边界（10）上：不算；C 从 (5,5) 起，这里才进得去。
    expect(boxSelect({ x: 10, y: 6, w: 2, h: 2 }, boxes)).toEqual(['C']);
  });

  it('负宽高（从右下往左上拖）也能选中', () => {
    expect(boxSelect({ x: 22, y: 9, w: -4, h: -4 }, boxes)).toEqual(['B']);
  });

  it('空框什么也不选', () => {
    expect(boxSelect({ x: 100, y: 100, w: 0, h: 0 }, boxes)).toEqual([]);
  });
});

describe('nextMode', () => {
  it('Tab 在对象/编辑之间跳；Esc 逐级退；1/2/3 进编辑', () => {
    expect(nextMode('object', 'tab')).toBe('edit');
    expect(nextMode('edit', 'tab')).toBe('object');
    expect(nextMode('skeleton', 'escape')).toBe('edit');
    expect(nextMode('edit', 'escape')).toBe('object');
    expect(nextMode('object', '2')).toBe('edit');
  });
});
