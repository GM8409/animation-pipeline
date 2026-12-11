// @vitest-environment happy-dom
// B3a · store 与 useSnap：两条纪律各一条用例
//
// 最要紧的是第三条：`select` 返回对象字面量时，**不许死循环**。
// 这是 `useSyncExternalStore` 最经典的红法（"The result of getSnapshot should be cached"），
// 而它的表现是页面白屏、控制台一行提示，容易被当成"react 不稳定"。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../../host/store/createStore';
import { shallowEqual, useSnap } from '../../host/store/useSnap';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('createStore', () => {
  it('set 同一个引用不通知（拖拽里会被调很多次）', () => {
    const store = createStore({ a: 1 });
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.set(store.get());
    expect(calls).toBe(0);
    store.set({ a: 2 });
    expect(calls).toBe(1);
  });

  it('函数式 set 拿到的是当前值；退订之后不再被叫', () => {
    const store = createStore(1);
    store.set((prev) => prev + 1);
    expect(store.get()).toBe(2);
    const off = store.subscribe(() => {
      throw new Error('退订之后不该再收到通知');
    });
    off();
    store.set(3);
    expect(store.get()).toBe(3);
  });
});

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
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

describe('useSnap', () => {
  it('选原始值：store 一变，DOM 跟着变', async () => {
    const store = createStore({ t: 0 });
    const View = () => {
      const t = useSnap(store, (state) => state.t);
      return <span data-testid="t">{t}</span>;
    };
    await act(async () => {
      root.render(<View />);
    });
    expect(host.textContent).toBe('0');

    await act(async () => {
      store.set({ t: 1 });
    });
    expect(host.textContent).toBe('1');
  });

  it('选对象字面量 + shallowEqual：不死循环，字段没变就不重渲染', async () => {
    const store = createStore({ x: 1, y: 2 });
    let renders = 0;
    const View = () => {
      renders += 1;
      const point = useSnap(store, (state) => ({ x: state.x, y: state.y }), shallowEqual);
      return (
        <span data-testid="p">
          {point.x},{point.y}
        </span>
      );
    };

    await act(async () => {
      root.render(<View />);
    });
    expect(host.textContent).toBe('1,2');

    const before = renders;
    await act(async () => {
      // 同一个值：新对象但浅比较相等 → 不该多渲染一次
      store.set({ x: 1, y: 2, extra: true } as { x: number; y: number });
    });
    expect(renders).toBe(before);
    expect(host.textContent).toBe('1,2');

    await act(async () => {
      store.set({ x: 9, y: 2 });
    });
    expect(host.textContent).toBe('9,2');
  });

  it('不传比较器时，返回对象字面量也会被缓存挡住（不会白屏，但会警告）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createStore({ x: 1 });
    let renders = 0;
    const View = () => {
      renders += 1;
      // 故意每次新对象；默认 Object.is 会觉得"变了"，但兜底保证同一快照只会算一次
      const point = useSnap(store, (state) => ({ x: state.x }));
      return <span data-testid="q">{point.x}</span>;
    };
    await act(async () => {
      root.render(<View />);
    });
    expect(host.textContent).toBe('1');
    expect(renders).toBeLessThan(3);
    // 兜底不能悄悄发生：必须留一句"该传 shallowEqual"
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('unmount 之后订阅被摘掉（不是只不渲染，是没人再听）', async () => {
    const store = createStore({ t: 0 });
    let calls = 0;
    const View = () => {
      calls += 1;
      const t = useSnap(store, (state) => state.t);
      return <span>{t}</span>;
    };
    await act(async () => {
      root.render(<View />);
    });
    const seen = calls;
    await act(async () => {
      root.unmount();
    });
    store.set({ t: 5 });
    expect(calls).toBe(seen);
  });
});
