// @vitest-environment happy-dom
// EditPointDock 行为锁定：点/线/面主视图、线子面板进入/退出与换件复位、三角化子面板与密度保留。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditPointDock } from '../../host/paint/docks/EditPointDock.tsx';
import type { EditPointDockProps } from '../../host/paint/docks/edit-point-dock-model.ts';
import { cardProto } from '../support/fixtures.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
});

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => {
    root.render(node);
  });
}

async function click(testid: string): Promise<void> {
  const el = host.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  if (el === null) throw new Error(`缺少 ${testid}`);
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function setRange(testid: string, value: number): Promise<void> {
  const el = host.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`);
  if (el === null) throw new Error(`缺少 ${testid}`);
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, String(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function protoWithTwoParts(): ReturnType<typeof cardProto> {
  const proto = cardProto('card');
  const body = proto.parts[0]!;
  return { ...proto, parts: [...proto.parts, { ...body, id: 'body2' }] };
}

function propsOf(proto: ReturnType<typeof cardProto>, over: Partial<EditPointDockProps> = {}): EditPointDockProps {
  return {
    found: { proto, path: '/tmp/card.json' },
    part: 'body',
    point: null,
    point2: null,
    points: [],
    editSub: 'point',
    edges: [],
    faces: [],
    addMode: null,
    onAddMode: vi.fn(),
    ...over,
  };
}

describe('EditPointDock', () => {
  it('点主视图显示已选 / 总数与摘要，面内加点回调当前模式', async () => {
    const onAddMode = vi.fn();
    const props = propsOf(cardProto('card'), {
      point: 0,
      point2: 1,
      points: [0, 1],
      onAddMode,
    });
    await render(<EditPointDock {...props} />);
    expect(host.querySelector('[data-testid="edit-selected-count"]')?.textContent).toBe('已选 2 / 32 点');
    expect(host.querySelector('[data-testid="paint-edit-summary"]')?.textContent).toContain('body：32 个点 · 1 个面');
    expect(host.querySelector('[data-testid="paint-edit-summary"]')?.textContent).toContain('第 1 个点 + 第 2 个点（Shift）');
    await click('paint-add-inside');
    expect(onAddMode).toHaveBeenCalledWith('inside');
  });

  it('细分边进入时立刻按默认 4 段预演，取消归还进入时的边并回主线属性', async () => {
    const onSubdivideLive = vi.fn();
    const onSubdivideCancel = vi.fn();
    const onEdgesChange = vi.fn();
    const edges = [[0, 1], [1, 2]] as const;
    const props = propsOf(cardProto('card'), {
      editSub: 'edge',
      edges,
      onSubdivideLive,
      onSubdivideCancel,
      onEdgesChange,
    });
    await render(<EditPointDock {...props} />);
    expect(host.querySelector('[data-testid="edit-selected-count"]')?.textContent).toBe('已选 2 / 32 边');
    await click('paint-edge-subdivide-open');
    expect(onSubdivideLive).toHaveBeenCalledWith(edges, 4, expect.objectContaining({ type: 'shape' }));
    expect(host.querySelector('[data-testid="paint-sub-n"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="edit-selected-count"]')?.textContent).toBe('已选 2 / 32 边');
    await click('paint-sub-cancel');
    expect(onSubdivideCancel).toHaveBeenCalledTimes(1);
    expect(onEdgesChange).toHaveBeenCalledWith(edges);
    expect(host.querySelector('[data-testid="paint-sub-n"]')).toBeNull();
    expect(host.querySelector('[data-testid="paint-edge-subdivide-open"]')).not.toBeNull();
  });

  it('换部件后线子面板自动回主线属性，不把旧子面板状态带到新部件', async () => {
    const proto = protoWithTwoParts();
    const props = propsOf(proto, { editSub: 'edge', edges: [[0, 1], [1, 2]], onSubdivideLive: vi.fn() });
    await render(<EditPointDock {...props} />);
    await click('paint-edge-subdivide-open');
    expect(host.querySelector('[data-testid="paint-sub-n"]')).not.toBeNull();
    await render(<EditPointDock {...props} part="body2" />);
    expect(host.querySelector('[data-testid="paint-sub-n"]')).toBeNull();
    expect(host.querySelector('[data-testid="paint-edge-subdivide-open"]')).not.toBeNull();
  });

  it('圆角子面板接入实时幅度并可按取消回主线属性', async () => {
    const onFilletEdges = vi.fn();
    const onFilletCancel = vi.fn();
    const onEdgesChange = vi.fn();
    const edges = [[0, 1], [1, 2]] as const;
    const props = propsOf(cardProto('card'), {
      editSub: 'edge',
      edges,
      onFilletEdges,
      onFilletCancel,
      onEdgesChange,
    });
    await render(<EditPointDock {...props} />);
    await click('paint-edge-fillet-open');
    expect(host.querySelector('[data-dock="edit-edge"] header span')?.textContent).toBe('圆角');
    await setRange('paint-fillet-pct', 20);
    expect(onFilletEdges).toHaveBeenCalledWith(edges, 20, 4, undefined);
    await click('paint-fillet-cancel');
    expect(onFilletCancel).toHaveBeenCalledTimes(1);
    expect(onEdgesChange).toHaveBeenCalledWith(edges);
    expect(host.querySelector('[data-testid="paint-fillet-pct"]')).toBeNull();
    expect(host.querySelector('[data-testid="paint-edge-fillet-open"]')).not.toBeNull();
  });

  it('三角化子面板进入、调密度、应用回面属性；密度在切子态后保留', async () => {
    const onTriangulateLive = vi.fn();
    const onTriangulateEnd = vi.fn();
    const onTriangulateCancel = vi.fn();
    const props = propsOf(cardProto('card'), {
      editSub: 'face',
      faces: [0],
      onTriangulateLive,
      onTriangulateEnd,
      onTriangulateCancel,
    });
    await render(<EditPointDock {...props} />);
    expect(host.querySelector('[data-testid="edit-selected-count"]')?.textContent).toBe('已选 1 / 1 面');
    await click('paint-face-tri-open');
    expect(onTriangulateLive).toHaveBeenCalledWith(4, expect.objectContaining({ type: 'shape' }));
    expect(host.querySelector('[data-dock="edit-face"] header span')?.textContent).toBe('三角化');
    await setRange('paint-tri-density', 5);
    expect(onTriangulateLive).toHaveBeenLastCalledWith(5, expect.objectContaining({ type: 'shape' }));
    await click('paint-tri-apply');
    expect(onTriangulateEnd).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="paint-face-tri-open"]')).not.toBeNull();

    await render(<EditPointDock {...props} editSub="point" />);
    await render(<EditPointDock {...props} editSub="face" />);
    await click('paint-face-tri-open');
    expect(host.querySelector<HTMLInputElement>('[data-testid="paint-tri-density"]')?.value).toBe('5');

    await click('paint-tri-cancel');
    expect(onTriangulateCancel).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="paint-face-tri-open"]')).not.toBeNull();
  });

  it('换部件时三角化子面板回主视图，但密度记忆保留', async () => {
    const proto = protoWithTwoParts();
    const props = propsOf(proto, { editSub: 'face', faces: [0], onTriangulateLive: vi.fn() });
    await render(<EditPointDock {...props} />);
    await click('paint-face-tri-open');
    await setRange('paint-tri-density', 6);
    await render(<EditPointDock {...props} part="body2" />);
    expect(host.querySelector('[data-testid="paint-tri-density"]')).toBeNull();
    expect(host.querySelector('[data-testid="paint-face-tri-open"]')).not.toBeNull();
    await click('paint-face-tri-open');
    expect(host.querySelector<HTMLInputElement>('[data-testid="paint-tri-density"]')?.value).toBe('6');
  });
});