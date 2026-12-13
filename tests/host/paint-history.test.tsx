// @vitest-environment happy-dom
// M0-02 · 撤销 / 重做的三个入口：键位、工具条两键、分域路由。
//
// 口径（draw `history.js`）：编辑态 Ctrl+Z 只退当前会话一步、不出编辑；骨架态退姿态一步；
// 对象态退文档层 `.bak`（一级、没有重做）。
import { describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { PaintToolbar } from '../../host/paint/docks/PaintRailBar.tsx';
import { usePaintKeys } from '../../host/paint/hooks/paint-keys.ts';
import { usePaintHistory } from '../../host/paint/hooks/usePaintHistory.ts';
import type { PaintDraftHandle } from '../../host/paint/hooks/usePaintDraft.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const mount = (element: ReturnType<typeof createElement>) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root.render(element); });
};

const unmount = () => {
  act(() => root.unmount());
  host.remove();
};

const press = (init: KeyboardEventInit) => {
  act(() => { dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); });
};

const draftOf = (hits: string[], canUndo = true, canRedo = true) =>
  ({
    undoStep: () => { hits.push('draft-undo'); return canUndo; },
    redoStep: () => { hits.push('draft-redo'); return canRedo; },
    canUndo,
    canRedo,
  }) as unknown as PaintDraftHandle;

describe('撤销 / 重做的分域路由', () => {
  it('编辑态退一步走会话栈：不出编辑，状态只说"已撤销一步"', () => {
    const hits: string[] = [];
    const Probe = () => {
      const h = usePaintHistory('edit', draftOf(hits), { undoStep: () => true, redoStep: () => true, canUndo: true, canRedo: true }, { run: () => hits.push('doc'), busy: false });
      return createElement(
        'div',
        null,
        createElement('button', { 'data-testid': 'u', onClick: h.undo }),
        createElement('span', { 'data-testid': 'status' }, h.status),
      );
    };
    mount(createElement(Probe));
    act(() => { (document.querySelector('[data-testid="u"]') as HTMLButtonElement).click(); });
    expect(hits).toEqual(['draft-undo']);
    expect(document.querySelector('[data-testid="status"]')?.textContent).toBe('已撤销一步（编辑会话）');
    unmount();
  });

  it('骨架态走姿态栈；对象态走文档 .bak，且没有重做', () => {
    const hits: string[] = [];
    const Probe = ({ mode }: { readonly mode: 'skeleton' | 'object' }) =>
      createElement(() => {
        const h = usePaintHistory(mode, draftOf(hits), { undoStep: () => { hits.push('pose'); return true; }, redoStep: () => { hits.push('pose-redo'); return true; }, canUndo: true, canRedo: true }, { run: () => hits.push('doc'), busy: false });
        return createElement(
          'div',
          null,
          createElement('button', { 'data-testid': 'u', onClick: h.undo }),
          createElement('button', { 'data-testid': 'r', onClick: h.redo }),
          createElement('span', { 'data-testid': 'status' }, h.status),
        );
      });
    mount(createElement(Probe, { mode: 'skeleton' }));
    act(() => { (document.querySelector('[data-testid="u"]') as HTMLButtonElement).click(); });
    expect(hits).toEqual(['pose']);
    act(() => { (document.querySelector('[data-testid="r"]') as HTMLButtonElement).click(); });
    expect(hits).toEqual(['pose', 'pose-redo']);
    unmount();

    mount(createElement(Probe, { mode: 'object' }));
    act(() => { (document.querySelector('[data-testid="u"]') as HTMLButtonElement).click(); });
    expect(hits).toEqual(['pose', 'pose-redo', 'doc']);
    act(() => { (document.querySelector('[data-testid="r"]') as HTMLButtonElement).click(); });
    expect(document.querySelector('[data-testid="status"]')?.textContent).toBe('对象态没有重做：文档层只有一级 .bak');
    unmount();
  });
});

describe('键位与工具条', () => {
  it('Ctrl+Z 退、Ctrl+Shift+Z 与 Ctrl+Y 重做；没修饰键的 Z 不算', () => {
    const hits: string[] = [];
    const Probe = () => {
      usePaintKeys('edit', () => undefined, () => undefined, undefined, undefined, undefined, () => hits.push('undo'), () => hits.push('redo'));
      return null;
    };
    mount(createElement(Probe));
    press({ code: 'KeyZ' });
    press({ code: 'KeyZ', ctrlKey: true });
    press({ code: 'KeyZ', ctrlKey: true, shiftKey: true });
    press({ code: 'KeyY', ctrlKey: true });
    expect(hits).toEqual(['undo', 'redo', 'redo']);
    unmount();
  });

  it('工具条两个键：没得重做时置灰，重做后点得动', () => {
    const hits: string[] = [];
    const Toolbar = ({ canRedo }: { readonly canRedo: boolean }) =>
      createElement(PaintToolbar, {
        skeleton: false, edit: true, current: 'card', part: 'body', selected: 1, editSub: 'point',
        onSub: () => undefined, onSkeleton: () => undefined, onEdit: () => undefined, onFit: () => undefined,
        dirty: true, onDone: () => undefined, onCancel: () => undefined,
        onUndo: () => hits.push('undo'), undoBusy: false,
        canUndo: true, canRedo,
        onRedo: () => hits.push('redo'),
      });
    mount(createElement(Toolbar, { canRedo: false }));
    const redo = document.querySelector('[data-testid="paint-redo"]') as HTMLButtonElement;
    expect(redo.disabled).toBe(true);
    expect(redo.title).toContain('没有可重做');
    const undo = document.querySelector('[data-testid="paint-undo"]') as HTMLButtonElement;
    expect(undo.title).toContain('不出编辑');
    act(() => { undo.click(); });
    expect(hits).toEqual(['undo']);
    unmount();

    mount(createElement(Toolbar, { canRedo: true }));
    const redo2 = document.querySelector('[data-testid="paint-redo"]') as HTMLButtonElement;
    expect(redo2.disabled).toBe(false);
    act(() => { redo2.click(); });
    expect(hits).toEqual(['undo', 'redo']);
    unmount();
  });
});
