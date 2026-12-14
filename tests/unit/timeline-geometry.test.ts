// 时间轴几何的三条纯算术：刻度间隔、轨道宽度、播放头滚回视野。
// 起因见 `host/app/docks/timeline-geometry.ts` 头注释：20s 的段尾部原先既看不见也点不到。
import { describe, expect, it } from 'vitest';
import { keepInView, stepFor, trackWidth } from '../../host/app/docks/timeline-geometry.ts';

/** 假的滚动容器：只带 keepInView 读的三个字段。 */
function box(scrollLeft: number, clientWidth: number) {
  return { scrollLeft, clientWidth } as unknown as HTMLElement;
}

describe('stepFor', () => {
  it('240px/s 用 0.25s 一格（0.1 太密、0.5 太疏）', () => {
    expect(stepFor(240)).toBe(0.25);
  });

  it('60px/s 用 1s 一格（下限夹紧之后也不挤）', () => {
    expect(stepFor(60)).toBe(1);
  });

  it('120px/s 用 0.5s 一格', () => {
    expect(stepFor(120)).toBe(0.5);
  });

  it('间隔 × px 永远不窄于 44px', () => {
    for (const px of [10, 30, 60, 90, 120, 180, 240, 480]) {
      expect(stepFor(px) * px).toBeGreaterThanOrEqual(44);
    }
  });

  it('极窄也不返回 0（ticksOf 会因为步长为 0 抛错）', () => {
    expect(stepFor(0)).toBe(60);
  });
});

describe('trackWidth', () => {
  it('按 px 铺满整段，末尾留 16px 给末刻度标签', () => {
    expect(trackWidth(3, 240)).toBe(736);
    expect(trackWidth(20, 60)).toBe(1216);
  });
});

describe('keepInView', () => {
  it('已经看得见就不动（不抢人的滚动条）', () => {
    const el = box(0, 1000);
    keepInView(el, 500);
    expect(el.scrollLeft).toBe(0);
  });

  it('跑到右边外面：滚到居中', () => {
    const el = box(0, 1000);
    keepInView(el, 1200);
    expect(el.scrollLeft).toBe(700);
  });

  it('跑到左边外面：同样居中，且不滚成负数', () => {
    const el = box(800, 1000);
    keepInView(el, 100);
    expect(el.scrollLeft).toBe(0);
  });

  it('贴边（24px 以内）也算出去了', () => {
    const el = box(0, 1000);
    keepInView(el, 990);
    expect(el.scrollLeft).toBeGreaterThan(0);
  });

  it('容器还没挂上时不炸', () => {
    expect(() => keepInView(null, 100)).not.toThrow();
  });
});