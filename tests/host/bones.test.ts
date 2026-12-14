// B7c · 骨链几何：`len` 第一次有消费者之后，"骨在哪、多长、跟不跟姿态"要能被单独证明
//
// 不测 React、不测 canvas：`boneSticksOf` / `boneTreeOf` 是纯几何与纯层级。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { boneSticksOf, boneTreeOf } from '../../runtime/bones';

const arm = (bones: unknown[], unit?: number): Prototype => {
  const result = PrototypeSchema.safeParse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    ...(unit === undefined ? {} : { unit }),
    bones,
    parts: [
      { id: 'hand', bone: bones[bones.length - 1] && (bones[bones.length - 1] as { id: string }).id, box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } },
    ],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

describe('boneSticksOf：`len` 到 B7c 才有消费者', () => {
  it('零长的根骨两端相同，子骨从父的 (at) 出发画 len 长', () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'arm', parent: 'root', x: 100, y: 0, ang: 0, len: 50 },
    ]);
    const sticks = boneSticksOf(proto, {});
    expect(sticks).toHaveLength(2);
    expect(sticks[0]).toEqual({ id: 'root', x1: 0, y1: 0, x2: 0, y2: 0 });
    expect(sticks[1]).toEqual({ id: 'arm', x1: 100, y1: 0, x2: 150, y2: 0 });
  });

  it('角度 90° 且 unit=2：长度按 unit 放大，方向朝下', () => {
    const proto = arm([{ id: 'root', parent: null, x: 0, y: 0, ang: 90, len: 50 }], 2);
    const [stick] = boneSticksOf(proto, {});
    expect(stick?.x2).toBeCloseTo(0, 6);
    expect(stick?.y2).toBeCloseTo(100, 6);
  });

  it('姿态增量沿父链累积：fore 转 -45° 后末端偏离父骨轴线', () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
    ]);
    const rest = boneSticksOf(proto, {}).find((stick) => stick.id === 'fore');
    const bent = boneSticksOf(proto, { fore: -45 }).find((stick) => stick.id === 'fore');
    expect(rest?.x2).toBeCloseTo(220, 6);
    expect(rest?.y2).toBeCloseTo(0, 6);
    expect(bent?.x1).toBeCloseTo(120, 6);
    expect(bent?.y2).toBeCloseTo(-Math.SQRT1_2 * 100, 6);
  });

  it('code / host 引擎没有骨：返回空数组而不是抛', () => {
    const code = PrototypeSchema.parse({ kind: 'spark', engine: 'code', file: 'prototypes/spark/x.js' });
    expect(boneSticksOf(code, {})).toEqual([]);
  });
});

describe('boneTreeOf：侧栏骨架树只要名字与层级', () => {
  it('根 depth 0、子按父链递增，顺序沿用书写顺序', () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
    ]);
    expect(boneTreeOf(proto).map((node) => [node.id, node.depth])).toEqual([
      ['root', 0],
      ['upper', 1],
      ['fore', 2],
    ]);
  });

  it('code 引擎没有树', () => {
    const code = PrototypeSchema.parse({ kind: 'spark', engine: 'code', file: 'prototypes/spark/x.js' });
    expect(boneTreeOf(code)).toEqual([]);
  });
});
