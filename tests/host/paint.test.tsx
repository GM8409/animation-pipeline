// @vitest-environment happy-dom
// B8e · 绘画台的两条硬约束：它是**另一个页面**，不是剪辑页里的一个视图
//
// 1. 竖条里有"剪辑 →"这条出口（两个入口互达），且它带上了 `root` 与 `writer`；
// 2. 台面上不出现"段 / 时间轴 / 播放"这些词——它们属于剪辑页，回到绘画台就是职责耦合。
import { describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { PaintDocks, PaintRail, PaintStage } from '../../host/paint/PaintChrome.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const mount = (element: ReturnType<typeof createElement>) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root.render(element);
  });
};

const unmount = () => {
  act(() => root.unmount());
  host.remove();
};

describe('绘画台', () => {
  it('竖条：素材 / 图层 / 剪辑→ / 打开…，没有模式键', () => {
    mount(createElement(PaintRail, { open: true, view: 'assets', count: 3, onView: () => undefined, onToggle: () => undefined }));
    const rail = document.querySelector('[data-testid="paint-rail"]') as HTMLElement;
    expect(rail.textContent).toContain('素材');
    expect(rail.textContent).toContain('图层');
    expect(rail.textContent).toContain('剪辑 →');
    expect(rail.querySelector('[data-testid="paint-object"]')).toBeNull();
    unmount();
  });

  it('剪辑出口带 root 与 writer：换页不改工程、不改写服务', () => {
    history.replaceState(null, '', '/host/paint/index.html?root=E%3A%2Fdemo&writer=http%3A%2F%2F127.0.0.1%3A5180');
    mount(createElement(PaintRail, { open: true, view: 'layers', count: 0, onView: () => undefined, onToggle: () => undefined }));
    const link = document.querySelector('[data-testid="paint-to-edit"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/host/app/index.html?root=E%3A%2Fdemo&writer=http%3A%2F%2F127.0.0.1%3A5180');
    unmount();
  });

  it('台面不说剪辑的话：没有段、时间轴、播放', () => {
    mount(
      createElement(PaintStage, {
        found: null,
        width: 1280,
        height: 720,
        bone: null,
        skeleton: false,
        onPick: () => undefined,
        onAng: () => undefined,
      }),
    );
    const text = (document.querySelector('[data-testid="paint-stage"]') as HTMLElement).textContent ?? '';
    expect(text).toContain('没有 fig 素材');
    expect(text).not.toContain('时间轴');
    expect(text).not.toContain('播放');
    unmount();
  });

  it('对象态坞只说素材的事：不出现骨架三块', () => {
    mount(
      createElement(PaintDocks, {
        found: null,
        node: null,
        tree: [],
        bone: null,
        skeleton: false,
        onPick: () => undefined,
        onBone: () => undefined,
        onDeleteBone: () => undefined,
        onBindPart: () => undefined,
      }),
    );
    const text = (document.querySelector('[data-testid="paint-dock"]') as HTMLElement).textContent ?? '';
    expect(text).toContain('先选一份素材');
    expect(document.querySelector('[data-dock="rigtree"]')).toBeNull();
    expect(text).not.toContain('这一段');
    unmount();
  });
});
