// @vitest-environment happy-dom
// M1-01 · 边细分坞：选中边 → 均分 n 段；改段数再点一次从基准重刷，不在细分结果上叠着分
import { describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { EditPointDock } from '../../host/paint/docks/EditPointDock.tsx';
import { PrototypeSchema } from '../../contract/schema/index';
import { subdivideEdges } from '../../runtime/interpreters/fig-topo.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Paint = { points: readonly (readonly [number, number])[]; faces: { loop: readonly number[] }[] };

const protoOf = (paint: Paint) => {
  const xs = paint.points.map(([x]) => x);
  const ys = paint.points.map(([, y]) => y);
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  return PrototypeSchema.parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [{
      id: 'body',
      bone: 'root',
      box,
      paint: { type: 'shape', fill: '#fff', ...paint },
    }],
  });
};

const square: Paint = { points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] };

let host: HTMLDivElement;
let root: Root;

const mount = (element: ReturnType<typeof createElement>) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(element));
};

const unmount = () => {
  act(() => root.unmount());
  host.remove();
};

const click = (testId: string) => {
  const node = host.querySelector(`[data-testid="${testId}"]`);
  if (node === null) throw new Error(`没有 ${testId}`);
  act(() => (node as HTMLElement).click());
};

const typeN = (value: string) => {
  const input = host.querySelector('[data-testid="paint-sub-n"]') as HTMLInputElement;
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

const dock = (proto: ReturnType<typeof protoOf>, onSubdivide: (edges: readonly (readonly [number, number])[], n: number, from?: unknown) => void) =>
  createElement(EditPointDock, {
    found: { proto, path: 'p.json' },
    part: 'body',
    point: null,
    editSub: 'edge' as const,
    edges: [[0, 1]] as const,
    addMode: null,
    onAddMode: () => undefined,
    onSubdivide: onSubdivide as never,
  });

describe('边细分', () => {
  it('选中 0-1 点「细分边」：默认 4 段，把选中的边和段数交出去', () => {
    const calls: { edges: readonly (readonly [number, number])[]; n: number; from: unknown }[] = [];
    mount(dock(protoOf(square), (edges, n, from) => calls.push({ edges, n, from })));
    click('paint-subdivide');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.edges).toEqual([[0, 1]]);
    expect(calls[0]?.n).toBe(4);
    expect(calls[0]?.from).toBeUndefined();
    unmount();
  });

  it('段数夹在 2–32：输 80 只按 32 算', () => {
    const calls: number[] = [];
    mount(dock(protoOf(square), (_edges, n) => calls.push(n)));
    typeN('80');
    click('paint-subdivide');
    expect(calls).toEqual([32]);
    unmount();
  });

  it('改段数重刷：第二次带基准快照，结果从原方形重新分 8 段而不是在 4 段上再分', () => {
    const calls: { n: number; from: unknown }[] = [];
    const after4 = subdivideEdges({ type: 'shape', fill: '#fff', ...square } as never, [[0, 1]], 4) as unknown as Paint;
    mount(dock(protoOf(square), (_edges, n, from) => calls.push({ n, from })));
    click('paint-subdivide');
    // 模拟落盘后模板刷新成 4 段的结果（选中被清空，靠坞内记忆接上）
    act(() => root.render(dock(protoOf(after4), (_edges, n, from) => calls.push({ n, from }))));
    const input = host.querySelector('[data-testid="paint-sub-n"]') as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '8');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    click('paint-subdivide');
    expect(calls.map((call) => call.n)).toEqual([4, 8]);
    expect(calls[1]?.from).toBeDefined();
    expect((calls[1]?.from as Paint).points).toEqual(square.points);
    unmount();
  });
});



