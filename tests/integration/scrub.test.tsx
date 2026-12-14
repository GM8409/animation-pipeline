// @vitest-environment happy-dom
// 时间轴坞新增的两件：播放头（点/拖定位）+ 段条（点段跳段头）。
//
// 断言按语义写：播放头的 `data-at`、seek 交出去的时刻；不按 CSS 写。
// 轨道左沿在 happy-dom 里没有真实布局（getBoundingClientRect 全 0），
// 所以这里把指针 x 直接当"轨道内像素"用——换算规则由 spans.test 里的纯函数兜住。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimelineDock } from '../../host/app/docks/TimelineDock';
import { ClipSchema } from '../../contract/schema/clip';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;

const clip = ClipSchema.parse({
  id: 'intro',
  duration: 3,
  entry: [],
  exit: { kind: 'fade', dur: 0.3 },
  channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
  behaviors: [
    { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0, w: 320, h: 200, opacity: [0, 1] } },
    { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 0.8, params: { to: { x: 40, y: 0 }, ease: 'inOut' } },
  ],
});

const spans = [
  { id: 'intro', start: 0, duration: 3 },
  { id: 'body', start: 3, duration: 4.5 },
];

const mount = (node: React.ReactNode) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('坞不许发请求'))));
});

afterEach(() => {
  if (root !== null) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
});

describe('笔播头 · 定位', () => {
  it('播放头按 local × pxPerSec 摆，并带 data-at', () => {
    const el = mount(<TimelineDock clip={clip} instanceId="A" beats={[]} pxPerSec={100} onEdit={() => {}} local={0.48} />);
    const head = el.querySelector<HTMLElement>('[data-testid="playhead"]');
    expect(head?.style.left).toBe('48px');
    expect(head?.dataset.at).toBe('0.48');
  });

  it('点轨道的空白处：交出一个段内时刻（px / pxPerSec），不碰数据', () => {
    const seeks: number[] = [];
    const el = mount(
      <TimelineDock clip={clip} instanceId="A" beats={[]} pxPerSec={100} onEdit={() => {}} local={0} onSeek={(next) => seeks.push(next)} />,
    );
    const track = el.querySelector<HTMLElement>('[data-testid="timeline-track"]');
    if (track === null) throw new Error('没有轨道');
    act(() => {
      track.dispatchEvent(new PointerEvent('pointerdown', { clientX: 150, pointerId: 1, bubbles: true }));
    });
    expect(seeks).toEqual([1.5]);
  });

  it('按在行为块上：不抢拖块的事件（不 seek）', () => {
    const seeks: number[] = [];
    const el = mount(
      <TimelineDock clip={clip} instanceId="A" beats={[]} pxPerSec={100} onEdit={() => {}} local={0} onSeek={(next) => seeks.push(next)} />,
    );
    const block = el.querySelector<HTMLElement>('.behavior-block');
    if (block === null) throw new Error('没有块');
    act(() => {
      block.dispatchEvent(new PointerEvent('pointerdown', { clientX: 20, pointerId: 1, bubbles: true }));
    });
    expect(seeks).toEqual([]);
  });

  it('拖播放头：按下后移动会连续交出时刻（松手就停）', () => {
    const seeks: number[] = [];
    const el = mount(
      <TimelineDock clip={clip} instanceId="A" beats={[]} pxPerSec={100} onEdit={() => {}} local={0} onSeek={(next) => seeks.push(next)} />,
    );
    const track = el.querySelector<HTMLElement>('[data-testid="timeline-track"]');
    if (track === null) throw new Error('没有轨道');
    act(() => {
      track.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, pointerId: 1, bubbles: true }));
      track.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, pointerId: 1, bubbles: true }));
      track.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, pointerId: 1, bubbles: true }));
      track.dispatchEvent(new PointerEvent('pointermove', { clientX: 260, pointerId: 1, bubbles: true }));
    });
    expect(seeks).toEqual([1, 2]);
  });
});

describe('段条 · 跳段', () => {
  it('多段才有段条；点 body 交出 body 的起点（全局时刻）', () => {
    const picked: number[] = [];
    const el = mount(
      <TimelineDock
        clip={clip}
        instanceId="A"
        beats={[]}
        onEdit={() => {}}
        spans={spans}
        onSeekGlobal={(t) => picked.push(t)}
      />,
    );
    const chip = el.querySelector<HTMLElement>('[data-testid="clip-chip-body"]');
    if (chip === null) throw new Error('没有 body 段条');
    expect(chip.dataset.current).toBe('0');
    expect(el.querySelector<HTMLElement>('[data-testid="clip-chip-intro"]')?.dataset.current).toBe('1');
    act(() => {
      chip.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(picked).toEqual([3]);
  });

  it('只有一段：不显示段条（一个按钮的"条"是噪音）', () => {
    const el = mount(<TimelineDock clip={clip} instanceId="A" beats={[]} onEdit={() => {}} spans={spans.slice(0, 1)} />);
    expect(el.querySelector('[data-testid="clip-bar"]')).toBeNull();
  });

  it('没选实例：轨里给一句下一步，播放头仍在（时间轴本身没丢）', () => {
    const el = mount(<TimelineDock clip={clip} instanceId={null} beats={[]} onEdit={() => {}} local={1} />);
    expect(el.textContent).toContain('点画布上的实例');
    expect(el.querySelector('[data-testid="playhead"]')).not.toBeNull();
  });
});

