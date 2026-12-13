import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype';
import { boneSticksOf } from '../../runtime/bones';
import { ikChainFrom, poseAfterDrag, solvePoseTo } from '../../host/paint/ops/paint-pose';

function node(id: string, parent: string | null, len = 1) {
  return { id, parent, depth: parent === null ? 0 : 1, len, ang: 0, name: null };
}

describe('姿态：FK 增量与 IK 解算', () => {
  it('FK 在起始增量上累加，跨 ±180 也不跳', () => {
    expect(poseAfterDrag(10, 0, 20)).toBe(30);
    expect(poseAfterDrag(0, 350, 10)).toBe(20);
    expect(poseAfterDrag(15, 10, 350)).toBe(-5);
  });

  it('IK 链沿唯一子骨延伸，分叉处停', () => {
    const tree = [node('root', null), node('a', 'root'), node('b', 'a'), node('c', 'b'), node('x', 'root')];
    expect(ikChainFrom(tree, 'root')).toEqual([]);
    expect(ikChainFrom(tree, 'a')).toEqual(['a', 'b', 'c']);
  });

  it('两节 IK 把链末端拉到目标点', () => {
    const proto = PrototypeSchema.parse({
      kind: 'arm', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }], unit: 1,
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 1 },
        { id: 'fore', parent: 'root', x: 1, y: 0, ang: 0, len: 1 },
      ],
      parts: [],
    });
    const pose = solvePoseTo(proto, {}, ['root', 'fore'], { x: 1, y: 1 });
    const tip = boneSticksOf(proto, pose).find((item) => item.id === 'fore');
    expect(tip).toBeDefined();
    expect(Math.hypot(tip!.x2 - 1, tip!.y2 - 1)).toBeLessThan(1e-3);
    expect(Object.keys(pose).length).toBeGreaterThan(0);
  });
});
