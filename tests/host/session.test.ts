// B6a · 三态与选中：纯函数，不需要 DOM
//
// 这些用例只断言"语义"，不碰指针——draw 的口径是"选中是语义、指针是交互"（R10 / R11），
// 指针那一半留给 `tests/integration/island.test.ts` 的 hitAll / overlay 两条。
import { describe, expect, it } from 'vitest';
import type { InstanceView } from '../../contract/types.ts';
import { boneSelection, boxSelect, nextMode, select, visibleIn } from '../../host/paint/session.ts';
import { EMPTY } from '../../host/paint/session.ts';

/** 骨架态可见面的判据是"它的素材里有部件绑了骨"（draw 的 `boundShape`），夹具只给 proto。 */
const view = (id: string, proto: string): InstanceView => ({ id, proto }) as unknown as InstanceView;

const views = [view('A', 'arm'), view('B', 'plain'), view('C', 'arm')];
/** 有部件绑骨的素材只有 arm（`boundKindsOf` 的产物同形）。 */
const bound = new Set(['arm']);

describe('visibleIn', () => {
  it('对象态不限制（返回 null，调用方不用建 Set）', () => {
    expect(visibleIn('object', EMPTY, views, bound)).toBe(null);
  });

  it('编辑态也是全部：挡中间帧靠 D11，不靠"把邻居藏起来"', () => {
    expect(visibleIn('edit', EMPTY, views, bound)).toBe(null);
    // 选中谁不影响可见面——摆位时要看得见旁边的文案与邻居
    expect(visibleIn('edit', { shapes: ['B'], bones: [] }, views, bound)).toBe(null);
  });

  it('骨架态：只显示**素材里绑了骨**的实例（draw 的 `boundShape`，不是"这份素材有骨"）', () => {
    // A 与 C 用同一份 arm：绑定在素材上，两只都该出现；B 的素材没有已绑部件。
    expect([...(visibleIn('skeleton', EMPTY, views, bound) ?? [])].sort()).toEqual(['A', 'C']);
    // 判据不在实例上：换一个空的 bound 集，同一批实例一只都不显示
    expect([...(visibleIn('skeleton', EMPTY, views, new Set<string>()) ?? [])]).toEqual([]);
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

describe('boneSelection：选骨与 Shift 多选（F7 的批量换父要用它）', () => {
  const ref = (instance: string, bone: string) => ({ instance, bone });

  it('不按 Shift：永远只留一根', () => {
    expect(boneSelection([ref('A', 'root')], 'A', 'fore', false)).toEqual([ref('A', 'fore')]);
  });

  it('Shift 累加、再点同一根就摘掉（与 draw 的 `boneIds()` 一组同义）', () => {
    const two = boneSelection([ref('A', 'upper')], 'A', 'fore', true);
    expect(two).toEqual([ref('A', 'upper'), ref('A', 'fore')]);
    expect(boneSelection(two, 'A', 'upper', true)).toEqual([ref('A', 'fore')]);
  });

  it('Shift 到另一只实例的骨：整组换成那一只（骨名只在素材内唯一，不许混两家）', () => {
    expect(boneSelection([ref('A', 'upper'), ref('A', 'fore')], 'B', 'root', true)).toEqual([ref('B', 'root')]);
  });

  it('点空白（bone 为 null）清空', () => {
    expect(boneSelection([ref('A', 'root')], 'A', null, true)).toEqual([]);
  });
});
