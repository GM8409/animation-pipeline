// @vitest-environment happy-dom
// B2c · 行为轨与刻度：能渲染、能派发命令、不改数据、不落盘
//
// 这一组用 happy-dom（只有这一组），全局仍是 node（todo-3 风险 3：别把全局改掉）。
// 断言按"语义"写：块的数量与位置、命令的内容；不按 CSS 细节写——样式全留 B3。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorTrack } from '../../host/components/widgets/BehaviorTrack';
import type { TrackBehavior } from '../../host/components/widgets/BehaviorTrack';
import { Scale, ticksOf } from '../../host/components/widgets/Scale';
import type { DragEdgeCommand } from '../../host/commands';

let host: HTMLDivElement | null = null;
let root: Root | null = null;

// React 19 的 act 需要这个标记，否则每条用例都刷一行 "not configured to support act(...)"。
// 警告不是失败，但"每次运行都刷一屏警告"会让真警告被忽略。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mount = (node: React.ReactNode) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return { root, container: host };
};

const three: TrackBehavior[] = [
  { bid: 'b1', action: 'appear', at: 0, dur: 0.4 },
  { bid: 'b2', action: 'move', at: 0.4, dur: 0.8 },
  { bid: 'b3', action: 'type', at: 1, dur: 0.6 },
];

beforeEach(() => {
  // 不落盘：组件里一旦有人偷发请求，这条会把它抓出来
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('组件不许发请求'))));
});

afterEach(() => {
  // 只清 DOM 不 unmount 会把 React root 留在内存里：全量跑时同一个 worker 复用模块，
  // 残留 root 的调度会串到下一个测试文件的 act 队列（cam 一带"世界视图没挂上"的可疑源）。
  if (root !== null) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe('BehaviorTrack · 渲染', () => {
  it('三条行为渲染三个块，位置与宽度按 pxPerSec 算', () => {
    const { container } = mount(<BehaviorTrack behaviors={three} pxPerSec={100} />);
    const blocks = [...container.querySelectorAll<HTMLElement>('.behavior-block')];
    expect(blocks.map((b) => b.dataset.bid)).toEqual(['b1', 'b2', 'b3']);
    expect(blocks.map((b) => b.style.left)).toEqual(['0px', '40px', '100px']);
    expect(blocks.map((b) => b.style.width)).toEqual(['40px', '80px', '60px']);
  });

  it('每个块都有右端手柄（拖的是时长，不是起点）', () => {
    const { container } = mount(<BehaviorTrack behaviors={three} pxPerSec={100} />);
    expect(container.querySelectorAll('[data-testid^="edge-"]')).toHaveLength(3);
  });

  it('传入的数组没有被改（组件只读）', () => {
    const snapshot = structuredClone(three);
    const { container } = mount(<BehaviorTrack behaviors={three} pxPerSec={100} />);
    const edge = container.querySelector<HTMLElement>('[data-testid="edge-b1"]');
    if (edge === null) throw new Error('没有手柄');
    act(() => {
      edge.dispatchEvent(new PointerEvent('pointerdown', { clientX: 40, pointerId: 1, bubbles: true }));
      edge.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, pointerId: 1, bubbles: true }));
      edge.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, pointerId: 1, bubbles: true }));
    });
    expect(three).toEqual(snapshot);
  });

  it('组件不发请求（不落盘）', () => {
    const { container } = mount(<BehaviorTrack behaviors={three} pxPerSec={100} />);
    expect(container.querySelectorAll('.behavior-block')).toHaveLength(3);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

describe('BehaviorTrack · 拖右端', () => {
  const drag = (container: HTMLElement, bid: string, from: number, to: number) => {
    const edge = container.querySelector<HTMLElement>(`[data-testid="edge-${bid}"]`);
    if (edge === null) throw new Error(`没有 ${bid} 的手柄`);
    act(() => {
      edge.dispatchEvent(new PointerEvent('pointerdown', { clientX: from, pointerId: 1, bubbles: true }));
      edge.dispatchEvent(new PointerEvent('pointermove', { clientX: to, pointerId: 1, bubbles: true }));
      edge.dispatchEvent(new PointerEvent('pointerup', { clientX: to, pointerId: 1, bubbles: true }));
    });
  };

  it('向右拖 60px、100px/s → dur 0.4 → 1.0，命令指向那条 bid', () => {
    const commands: DragEdgeCommand[] = [];
    const { container } = mount(
      <BehaviorTrack behaviors={three} pxPerSec={100} onCommand={(c) => commands.push(c)} />,
    );
    drag(container, 'b1', 40, 100);
    expect(commands).toEqual([{ type: 'drag.edge', bid: 'b1', dur: 1 }]);
  });

  it('向左拖不会给出非正时长（有下限，而且 schema 也不收 0）', () => {
    const commands: DragEdgeCommand[] = [];
    const { container } = mount(
      <BehaviorTrack behaviors={three} pxPerSec={100} onCommand={(c) => commands.push(c)} />,
    );
    drag(container, 'b1', 40, -400);
    expect(commands.at(-1)?.dur).toBe(0.05);
  });

  it('单向拖是多条 move：每一帧一条命令，样式不改（谁看得见由外部决定）', () => {
    const commands: DragEdgeCommand[] = [];
    const { container } = mount(
      <BehaviorTrack behaviors={three} pxPerSec={100} onCommand={(c) => commands.push(c)} />,
    );
    const edge = container.querySelector<HTMLElement>('[data-testid="edge-b2"]');
    if (edge === null) throw new Error('没有手柄');
    act(() => {
      edge.dispatchEvent(new PointerEvent('pointerdown', { clientX: 120, pointerId: 1, bubbles: true }));
      for (const x of [130, 150, 180]) {
        edge.dispatchEvent(new PointerEvent('pointermove', { clientX: x, pointerId: 1, bubbles: true }));
      }
      edge.dispatchEvent(new PointerEvent('pointerup', { clientX: 180, pointerId: 1, bubbles: true }));
    });
    expect(commands.map((c) => c.dur)).toEqual([0.9, 1.1, 1.4]);
    // 组件没有自己移动块：宽度仍是 80px（0.8s × 100）
    expect(container.querySelector<HTMLElement>('[data-bid="b2"]')?.style.width).toBe('80px');
  });

  it('没给 onCommand 也不炸（干燥渲染）', () => {
    const { container } = mount(<BehaviorTrack behaviors={three} pxPerSec={100} />);
    expect(() => drag(container, 'b1', 40, 90)).not.toThrow();
  });
});

describe('Scale · 刻度与拍子', () => {
  it('3 秒、1 秒一步 → 4 条刻度（含 0 与末刻度）', () => {
    expect(ticksOf(3, 1).map((t) => t.at)).toEqual([0, 1, 2, 3]);
  });

  it('0.5 秒一步、时长 3 → 7 条，且末刻度正好是 3（不靠浮点累加）', () => {
    const ticks = ticksOf(3, 0.5);
    expect(ticks).toHaveLength(7);
    expect(ticks.at(-1)?.at).toBe(3);
  });

  it('步长非正直接拒（否则刻度是死循环或空）', () => {
    expect(() => ticksOf(3, 0)).toThrow(/大于 0/);
  });

  it('刻度与拍子都按 pxPerSec 定位', () => {
    const { container } = mount(
      <Scale duration={3} pxPerSec={100} step={1} beats={[{ at: 1.2, intent: 'gap' }]} />,
    );
    expect(container.querySelectorAll('.scale-tick')).toHaveLength(4);
    const beat = container.querySelector<HTMLElement>('.scale-beat');
    expect(beat?.style.left).toBe('120px');
    expect(beat?.dataset.intent).toBe('gap');
  });
});
