// @vitest-environment happy-dom
// F6 · 侧栏骨架树的空态：`bones: []` 时给"＋ 根骨"入口（draw 的 `#skAddRoot`）
//
// 这条只证明"空态里有入口、点了把 kind 交回壳"——写盘那半在 `fig-struct-extra.test.ts`
// （`addRootOf`）与 `useBoneEdit` 的分派里，不重复测。
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { PrototypeSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import { BoneTree } from '../../host/app/docks/BoneTree.tsx';

// 与 `inspector.test.ts` 同一条纪律：告诉 React 我们在 act 里渲染（否则每次 act 都刷警告）。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const proto = (bones: unknown[]): Prototype => {
  const result = PrototypeSchema.safeParse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones,
    parts: [{ id: 'hand', box: { x: 0, y: 0, w: 10, h: 10 }, paint: { type: 'shape', fill: '#fff' } }],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

let host: HTMLDivElement;
let root: Root;

const mount = () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
};

const render = async (element: ReturnType<typeof createElement>) => {
  await act(async () => {
    root.render(element);
  });
};

const unmount = async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
};

describe('BoneTree · 空骨架加根骨（F6）', () => {
  it('没有骨：出"＋ 根骨"，点了把 kind 交回', async () => {
    mount();
    const kinds: string[] = [];
    await render(
      createElement(BoneTree, {
        prototype: proto([]),
        instanceId: 'A',
        picked: [],
        onPick: () => {},
        onAddRoot: (kind: string) => kinds.push(kind),
      }),
    );
    const button = document.querySelector('[data-testid="add-root"]');
    expect(button).not.toBeNull();
    await act(async () => {
      (button as HTMLElement).click();
    });
    expect(kinds).toEqual(['arm']);
    await unmount();
  });

  it('没有原型 / 没给回调：空态照旧，但不出现按钮（点了没反应比没有更糟）', async () => {
    mount();
    await render(createElement(BoneTree, { prototype: null, instanceId: null, picked: [], onPick: () => {} }));
    expect(document.querySelector('[data-testid="bone-tree-empty"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="add-root"]')).toBeNull();
    await unmount();
  });

  it('有骨：树照旧按缩进列出，骨名优先显示（`name（id）`）', async () => {
    mount();
    await render(
      createElement(BoneTree, {
        prototype: proto([
          { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0, name: '整体' },
          { id: 'arm', parent: 'root', x: 0, y: 0, ang: 0, len: 50 },
        ]),
        instanceId: 'A',
        picked: [],
        onPick: () => {},
      }),
    );
    expect(document.querySelector('[data-testid="add-root"]')).toBeNull();
    expect(document.querySelector('[data-testid="bone-root"]')?.textContent).toContain('整体（root）');
    expect(document.querySelector('[data-testid="bone-arm"]')?.textContent).toContain('arm');
    await unmount();
  });
});
