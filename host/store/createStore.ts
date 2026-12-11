// B3a · 最小可写 store：只有一个值 + 一组监听者
//
// 为什么不用 `useState`：工程数据的权威在文件里，界面拿到的是一份快照。
// 快照必须能被"文件变了"这件事替换掉，而 `useState` 的 setter 只在组件内部，
// 谁都能拿着它改，久了就出现"坞里改了、别处没改"。
//
// 这里刻意只有三个方法。没有 `actions`、没有中间件、没有状态机——
// 命令表在 `host/app/commands.ts`，这一层不该知道任何业务名词。
export interface Store<S> {
  get(): S;
  set(next: S | ((prev: S) => S)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<S>(initial: S): Store<S> {
  let value = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => value,
    set: (next) => {
      const resolved = typeof next === 'function' ? (next as (prev: S) => S)(value) : next;
      // 同一个引用不通知：`set` 在拖拽里会被调很多次，多余的通知会让坞跟着 pointermove 跑。
      if (Object.is(resolved, value)) return;
      value = resolved;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
