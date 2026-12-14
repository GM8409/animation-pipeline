// 标注画笔：箭头从盒子边上出去、目标不在场就不画。
//
// 这两条都是手测能一眼看出来的事：线从卡片中心穿出去 = 像划痕；目标缺失还画 = 飞到原点。
import { describe, expect, it } from 'vitest';
import type { InstanceView, Raster } from '../../contract/types';
import { world } from '../../contract/types';
import { arrowPath, drawArrows, edgeToward } from '../../runtime/annotate';

const viewOf = (over: Partial<InstanceView> & { id: string }): InstanceView => ({
  proto: 'card',
  at: world(0, 0),
  structure: {},
  content: {},
  box: { x: 0, y: 0, w: 100, h: 50 },
  alpha: 1,
  focus: 1,
  depth: 1,
  z: 1,
  spec: {},
  ...over,
});

const paths: { d: string; stroke?: string }[] = [];
const recorder = (): Raster => ({
  save: () => undefined,
  restore: () => undefined,
  translate: () => undefined,
  rotate: () => undefined,
  scale: () => undefined,
  alpha: () => undefined,
  rect: () => undefined,
  path: (d, paint) => paths.push({ d, stroke: paint.stroke }),
  text: () => undefined,
  mesh: () => undefined,
});

describe('edgeToward · 从边上出去，不从中心穿', () => {
  it('正右方：落点在右边中点', () => {
    const box = { x: 0, y: 0, w: 100, h: 50 };
    expect(edgeToward(box, { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
  });

  it('正下方：落点在下边中点', () => {
    const box = { x: 10, y: 10, w: 100, h: 50 };
    expect(edgeToward(box, { x: 60, y: 900 })).toEqual({ x: 60, y: 60 });
  });

  it('斜着：落点在先碰到的那条边上（不是角、也不在中心）', () => {
    const box = { x: 0, y: 0, w: 100, h: 50 };
    const edge = edgeToward(box, { x: 200, y: -100 });
    // 中心 (50,25) 朝 (200,-100)：dx=150 dy=-125 → 先到上边（k=25/125=0.2），x = 50+30
    expect(edge).toEqual({ x: 80, y: 0 });
  });

  it('目标就在中心：不炸、原地返回', () => {
    expect(edgeToward({ x: 0, y: 0, w: 100, h: 50 }, { x: 50, y: 25 })).toEqual({ x: 50, y: 25 });
  });
});

describe('arrowPath · 一条线加两笔头', () => {
  it('含起点、终点与两笔头（三个 M）', () => {
    const d = arrowPath({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(d.startsWith('M 0 0 L 100 0')).toBe(true);
    expect(d.match(/M /g)).toHaveLength(2);
  });

  it('距离极短时退化成一笔线（头不会画到起点外面）', () => {
    expect(arrowPath({ x: 0, y: 0 }, { x: 0, y: 0 })).toBe('M 0 0 L 0 0');
  });
});

describe('drawArrows · 该画的画、该跳的跳', () => {
  it('目标在场：画一条金色箭头', () => {
    paths.length = 0;
    const drawn = drawArrows(recorder(), [
      viewOf({ id: 'A', relation: { target: 'S' } }),
      viewOf({ id: 'S', box: { x: 300, y: 0, w: 100, h: 50 } }),
    ]);
    expect(drawn).toBe(1);
    expect(paths[0]?.stroke).toBe('#ffc857');
  });

  it('目标不在场：不画（不飞到原点）', () => {
    paths.length = 0;
    expect(drawArrows(recorder(), [viewOf({ id: 'A', relation: { target: 'GHOST' } })])).toBe(0);
    expect(paths).toHaveLength(0);
  });

  it('目标写成世界点：照样画', () => {
    paths.length = 0;
    expect(drawArrows(recorder(), [viewOf({ id: 'A', relation: { target: { x: 400, y: 25 } } })])).toBe(1);
  });

  it('透明或不在 only 里的实例不画', () => {
    paths.length = 0;
    const views = [viewOf({ id: 'A', relation: { target: { x: 400, y: 25 } } })];
    expect(drawArrows(recorder(), views, { only: new Set(['X']) })).toBe(0);
    expect(drawArrows(recorder(), [viewOf({ id: 'A', alpha: 0, relation: { target: { x: 1, y: 1 } } })])).toBe(0);
  });
});