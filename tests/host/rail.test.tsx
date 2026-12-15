// @vitest-environment happy-dom
// F11-1 · 左侧竖条：只管"打开哪个面板"（draw 的 `aside.rail`）
//
// 模式不在这里——那三个键挪到了画布顶上的 `ToolBar`（同一条 draw 依据：竖条是面板入口）。
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { Rail } from '../../host/app/Rail.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const click = async (testId: string) => {
  await act(async () => {
    (document.querySelector(`[data-testid="${testId}"]`) as HTMLElement).click();
  });
};

const base = {
  view: 'projects' as const,
  onView: () => {},
  onOpen: () => {},
  onPaint: () => {},
  onToggle: () => {},
  open: true,
  count: 4,
};

describe('Rail · 面板入口（F11-1）', () => {
  it('两个视图按钮 + 打开 + 去绘画 + 收起；不再有模式键（模式在工具条）', async () => {
    mount();
    await render(createElement(Rail, base));
    for (const id of ['rail-projects', 'rail-layers', 'rail-open', 'rail-paint', 'rail-toggle']) {
      expect(document.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
    }
    expect(document.querySelector('[data-testid="mode-object"]')).toBeNull();
    expect(document.querySelector('[data-testid="rail-projects"]')?.getAttribute('data-on')).toBe('1');
    await unmount();
  });

  it('"绘画 · 做素材"交回 onPaint：两页互相走，竖条是入口', async () => {
    mount();
    const calls: string[] = [];
    await render(createElement(Rail, { ...base, onPaint: () => calls.push('paint') }));
    await click('rail-paint');
    expect(calls).toEqual(['paint']);
    await unmount();
  });

  it('点"图层"交回 layers；素材计数画在按钮上', async () => {
    mount();
    const views: string[] = [];
    await render(createElement(Rail, { ...base, onView: (next: string) => views.push(next) }));
    expect(document.querySelector('[data-testid="rail-projects"]')?.textContent).toContain('4');
    await click('rail-layers');
    expect(views).toEqual(['layers']);
    await unmount();
  });

  it('收起之后没有"当前视图"高亮，按钮改说"展开"', async () => {
    mount();
    await render(createElement(Rail, { ...base, open: false, view: 'layers' }));
    expect(document.querySelector('[data-testid="rail-layers"]')?.getAttribute('data-on')).toBe('0');
    // 纯图标钮：展开/收起只在 title / aria-label 里，不在文字里。
    expect(document.querySelector('[data-testid="rail-toggle"]')?.getAttribute('aria-label')).toContain('展开');
    await unmount();
  });

  it('"打开…"与"收起"各交回各的回调', async () => {
    mount();
    const calls: string[] = [];
    await render(
      createElement(Rail, { ...base, onOpen: () => calls.push('open'), onToggle: () => calls.push('toggle') }),
    );
    await click('rail-open');
    await click('rail-toggle');
    expect(calls).toEqual(['open', 'toggle']);
    await unmount();
  });
});
