// @vitest-environment happy-dom
// B3 前置 · 假设 1：happy-dom 里能不能跑 `createRoot` + `useSyncExternalStore`
//
// 这条不测业务，只测"这套工具在这台机器上成立吗"。不成立就得换 jsdom（多一个依赖，
// 且和 node 全局配置打架），成立的话 B3 的 store 就能用 React 自带的那一个，
// 不必自己写订阅器——后者迟早会长成 draw 那个 720 行函数的形状。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 最小外部 store：与 `useSnap` 将要包住的形状一致（get / set / subscribe）。 */
const makeStore = () => {
  let value = 1;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: number) => {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    listeners,
  };
};

const View = ({ store }: { store: ReturnType<typeof makeStore> }) => {
  const value = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <span data-testid="v">{value}</span>;
};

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

describe('happy-dom 能不能撑起 store', () => {
  it('createRoot 能渲染，外部 set 之后 DOM 跟着变', async () => {
    const store = makeStore();
    await act(async () => {
      root.render(<View store={store} />);
    });
    expect(host.textContent).toBe('1');

    await act(async () => {
      store.set(2);
    });
    expect(host.textContent).toBe('2');
  });

  it('unmount 之后订阅被清掉（不是只不渲染，是没人再听）', async () => {
    const store = makeStore();
    await act(async () => {
      root.render(<View store={store} />);
    });
    expect(store.listeners.size).toBe(1);

    await act(async () => {
      root.unmount();
    });
    expect(store.listeners.size).toBe(0);
  });

  it('同一份快照 set 两次相同值：DOM 不变（selector 比较得住）', async () => {
    const store = makeStore();
    await act(async () => {
      root.render(<View store={store} />);
    });
    await act(async () => {
      store.set(2);
      store.set(2);
    });
    expect(host.textContent).toBe('2');
  });
});
