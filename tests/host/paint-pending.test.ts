// 待定实例：只在宿主里存在，合进当前原型给画布 / 侧栏看；并不写盘。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype.ts';
import { partFromDrag } from '../../host/paint/ops/paint-create.ts';
import { nameNewPart, nextPartIdOf, rebuildPending, withPendingPart } from '../../host/paint/ops/paint-pending.ts';

const proto = PrototypeSchema.parse({
  kind: 'card',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
  parts: [{ id: 'body', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape', fill: '#fff' } }],
});
if (proto.engine !== 'fig') throw new Error('夹具应该是一份 fig 原型');

describe('创建事务的待定实例', () => {
  it('id / 名字按已有前缀补，不抢已删 id', () => {
    expect(nextPartIdOf(['part2'])).toBe('part1');
    expect(nextPartIdOf(['part1', 'part3'])).toBe('part2');
    const named = nameNewPart(
      { box: { x: 0, y: 0, w: 10, h: 10 }, name: '矩形' },
      [{ name: '矩形 1' }, { name: '矩形 3' }],
    );
    expect(named.name).toBe('矩形 3');
  });

  it('合进原型时不动原数组；待定件按 shape 画法给出点 / 面', () => {
    const part = partFromDrag('rect', [10, 10], [50, 40])!;
    const pending = { id: 'part1', material: 'card', bone: null, part, source: { tool: 'rect' as const, a: [10, 10] as const, b: [50, 40] as const } };
    const merged = withPendingPart(proto, pending);
    if (merged.engine !== 'fig') throw new Error('合出来应该还是 fig');
    expect(proto.parts).toHaveLength(1);
    expect(merged.parts).toHaveLength(2);
    expect(merged.parts[1]?.paint).toMatchObject({ type: 'shape', fill: '#e8e8ef', stroke: '#1c2431' });
    expect(merged.parts[1]?.id).toBe('part1');
  });

  it('提交在途时同 id 已在原型里，不再叠第二份', () => {
    const part = partFromDrag('rect', [10, 10], [50, 40])!;
    const pending = { id: 'body', material: 'card', bone: null, part, source: { tool: 'rect' as const, a: [10, 10] as const, b: [50, 40] as const } };
    const merged = withPendingPart(proto, pending);
    if (merged.engine !== 'fig') throw new Error('合出来应该还是 fig');
    expect(merged.parts.map((item) => item.id)).toEqual(['body']);
  });

  it('选项改了只重算待定件，名字与 source 不变', () => {
    const part = partFromDrag('rect', [0, 0], [100, 80])!;
    const pending = { id: 'part1', material: 'card', bone: null, part, source: { tool: 'rect' as const, a: [0, 0] as const, b: [100, 80] as const } };
    const next = rebuildPending(pending, { fillet: 25, segs: 4 });
    expect(next.id).toBe('part1');
    expect(next.part.name).toBe(part.name);
    expect((next.part.points?.length ?? 0)).toBeGreaterThan(part.points?.length ?? 0);
  });
});
