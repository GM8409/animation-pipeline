// B8o · 对象态合并 / 布尔（draw 的 merge / trim / trimIn / union）
//
// 只证明语义：世界坐标烘焙、目标继承、守卫原因、洞环、结果多块拒绝、绑定件整批拒绝。
import { describe, expect, it } from 'vitest';
import { FigProtoShape } from '../../contract/schema/fig';
import type { FigProto, Part } from '../../contract/schema/fig';
import { figEdit } from '../../runtime/interpreters/fig';
import { areaAvailability } from '../../runtime/interpreters/fig-area';

const square = (id: string, layer: string, x: number, y: number, size: number, extra: Partial<Part> = {}): Part => ({
  id,
  layer,
  box: { x, y, w: size, h: size },
  paint: {
    type: 'shape',
    points: [[x, y], [x + size, y], [x + size, y + size], [x, y + size]],
    faces: [{ loop: [0, 1, 2, 3] }],
  },
  ...extra,
});

const protoOf = (...parts: Part[]): FigProto => FigProtoShape.parse({
  kind: 'g', engine: 'fig',
  layers: [
    { id: 'l1', name: '层一' },
    { id: 'l2', name: '层二' },
  ],
  bones: [],
  parts,
});

const areaOf = (part: Part): number => {
  const points = part.paint.type === 'shape' ? part.paint.points ?? [] : [];
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
};

describe('合并（draw 的 `mergeSelectedShapes`）', () => {
  it('两件烘焙成一个实例：点数 / 面数累加，源件删除，样式与 id 归目标', () => {
    const out = figEdit(protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l1', 3, 0, 2)), { k: 'merge', parts: ['a', 'b'] });
    const target = out.proto.parts.find((part) => part.id === 'a')!;
    expect(out.proto.parts.map((part) => part.id)).toEqual(['a']);
    expect(out.select).toEqual(['a']);
    expect(target.paint.type === 'shape' ? target.paint.points?.length : 0).toBe(8);
    expect(target.paint.type === 'shape' ? target.paint.faces?.length : 0).toBe(2);
    expect(target.box).toEqual({ x: 0, y: 0, w: 5, h: 2 });
    expect(target.rot).toBeUndefined();
    expect(target.pivot).toBeUndefined();
  });

  it('跨层允许（draw 合并没有同层守卫），结果留在目标层', () => {
    const out = figEdit(protoOf(square('a', 'l2', 0, 0, 2), square('b', 'l1', 3, 0, 2)), { k: 'merge', parts: ['a', 'b'] });
    expect(out.proto.parts[0]!.layer).toBe('l2');
  });

  it('绑定件整批拒绝，不做静默解绑', () => {
    const bound = square('b', 'l1', 3, 0, 2, { bone: 'root' });
    const proto = FigProtoShape.parse({
      ...protoOf(square('a', 'l1', 0, 0, 2), bound),
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 1 }],
    });
    expect(proto.parts[1]!.bone).toBe('root');
    expect(() => figEdit(proto, { k: 'merge', parts: ['a', 'b'] })).toThrow(/已绑定骨/);
  });

  it('少于两件拒绝', () => {
    expect(() => figEdit(protoOf(square('a', 'l1', 0, 0, 2)), { k: 'merge', parts: ['a'] })).toThrow(/至少两个/);
  });
});

describe('布尔（draw 的 `trimSelection` / `trimInnerSelection` / `unionSelection`）', () => {
  it('外裁剪：上层做刀，从下层 diff 掉重叠，上层保留，选择仍是两件', () => {
    const out = figEdit(protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l1', 1, 1, 2)), { k: 'trim', parts: ['a', 'b'] });
    const a = out.proto.parts.find((part) => part.id === 'a')!;
    expect(out.proto.parts.map((part) => part.id)).toEqual(['a', 'b']);
    expect(out.select).toEqual(['a', 'b']);
    expect(a.paint.type === 'shape' ? a.paint.points?.length : 0).toBe(6);
    expect(areaOf(a)).toBeCloseTo(3, 6);
  });

  it('内裁剪：只保留下层被上层盖住的部分（剪贴蒙版）', () => {
    const out = figEdit(protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l1', 1, 1, 2)), { k: 'trimIn', parts: ['a', 'b'] });
    const a = out.proto.parts.find((part) => part.id === 'a')!;
    expect(a.paint.type === 'shape' ? a.paint.points?.length : 0).toBe(4);
    expect(areaOf(a)).toBeCloseTo(1, 6);
    expect(a.box).toEqual({ x: 1, y: 1, w: 1, h: 1 });
  });

  it('求并：容成一个外轮廓，下层继承样式，上层删除，选择收敛到下层', () => {
    const out = figEdit(protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l1', 1, 1, 2)), { k: 'union', parts: ['a', 'b'] });
    const a = out.proto.parts.find((part) => part.id === 'a')!;
    expect(out.proto.parts.map((part) => part.id)).toEqual(['a']);
    expect(out.select).toEqual(['a']);
    expect(a.paint.type === 'shape' ? a.paint.points?.length : 0).toBe(8);
    expect(areaOf(a)).toBeCloseTo(7, 6);
  });

  it('外裁剪且刀自带洞：洞不会被内核快速路径削掉（draw 的分解）', () => {
    const donut: Part = {
      ...square('b', 'l1', 0, 0, 4),
      paint: {
        type: 'shape',
        points: [[0, 0], [4, 0], [4, 4], [0, 4], [1, 1], [1, 3], [3, 3], [3, 1]],
        faces: [{ loop: [0, 1, 2, 3], holes: [[4, 5, 6, 7]] }],
      },
    };
    const out = figEdit(protoOf(square('a', 'l1', 0.5, 0.5, 2), donut), { k: 'trim', parts: ['a', 'b'] });
    const a = out.proto.parts.find((part) => part.id === 'a')!;
    // 下层跨过刀洞的实心边：外裁剪后应只剩“下层 ∩ 洞”那一块，洞不会被削掉。
    expect(areaOf(a)).toBeCloseTo(2.25, 6);
    expect(a.paint.type === 'shape' ? a.paint.points?.length : 0).toBe(4);
  });

  it('结果多块：明确拒绝，不悄悄只留一块', () => {
    const bar: Part = {
      ...square('b', 'l1', 0.5, -1, 2),
      paint: { type: 'shape', points: [[0.5, -1], [1.5, -1], [1.5, 3], [0.5, 3]], faces: [{ loop: [0, 1, 2, 3] }] },
    };
    const out = areaAvailability(protoOf(square('a', 'l1', 0, 0, 2), bar), 'trim', ['a', 'b']);
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/多块/);
  });

  it('跨层拒绝', () => {
    expect(() => figEdit(protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l2', 1, 1, 2)), { k: 'union', parts: ['a', 'b'] })).toThrow(/同一图层/);
  });

  it('相交为空拒绝', () => {
    expect(areaAvailability(protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l1', 5, 5, 2)), 'trim', ['a', 'b']).reason).toMatch(/没有相交区域/);
  });

  it('锁定层拒绝', () => {
    const proto = protoOf(square('a', 'l1', 0, 0, 2), square('b', 'l1', 1, 1, 2));
    const locked: FigProto = { ...proto, layers: [{ id: 'l1', name: '层一', locked: true }] };
    expect(areaAvailability(locked, 'union', ['a', 'b']).reason).toMatch(/锁定/);
  });
});
