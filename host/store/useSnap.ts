// B3a · `useSnap`：React 侧唯一的读口（arch-4 G7）
//
// 形状是 `useSyncExternalStore` 加一层"选中值的缓存"。第二层不能省：
// `select` 返回对象字面量时每次都是新引用，`useSyncExternalStore` 会认为快照一直在变，
// 直接死循环（React 会抛 "The result of getSnapshot should be cached"）。
// 所以这里缓存上一次的选中值，用 `isEqual`（默认 `Object.is`）挡住引用差。
//
// 纪律（写在文件头，违反时症状在别处）：
//   · `select` 只允许读，不许在里面算新数据、不许 setState；
//   · 默认比较是 `Object.is` —— 要返回对象就用 `shallowEqual`，别指望默认帮你兜；
//   · 一个组件里多个 `useSnap` 各选各的，别一次选回整棵树（那就是没拆）。
//
// **兜底（2026-12-11 实测踩到）**：不传比较器又返回对象字面量，`useSyncExternalStore`
// 会无限重渲染（`Maximum update depth exceeded`，页面白屏）。这种失败太贵，所以
// 默认比较器下额外做一次浅比较：相等就返回上一次的引用，并 `console.warn` 一次
// 提醒"该传 shallowEqual"。代价是浅比较只比一层，嵌套对象仍要自己传比较器。
import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import type { Store } from './createStore';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 浅比较：给"要选回一个小对象"的场合用。只比一层，嵌套对象仍是引用比较。 */
export function shallowEqual<T extends object>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) return false;
  }
  return true;
}

export function useSnap<S, T>(
  store: Store<S>,
  select: (state: S) => T,
  isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  // `select` 每次都可能是新函数（内联箭头），放进 deps 会让订阅反复重建；
  // 走 ref 之后，`getSnapshot` 的引用只跟 store / isEqual 变。
  const selectRef = useRef(select);
  selectRef.current = select;

  const cache = useRef<{ has: boolean; value: T }>({ has: false, value: undefined as T });
  const warned = useRef(false);

  const getSnapshot = useMemo(() => {
    // 换了 store 或比较器，缓存必须作废，否则会拿另一棵树的旧值。
    cache.current = { has: false, value: undefined as T };
    return () => {
      const next = selectRef.current(store.get());
      const prev = cache.current;
      if (prev.has && isEqual(prev.value, next)) return prev.value;

      // 兜底：默认比较器 + 两边都是普通对象 + 浅比较相等 → 沿用旧引用。
      if (prev.has && isEqual === Object.is && isPlainObject(prev.value) && isPlainObject(next)) {
        if (shallowEqual(prev.value, next)) {
          if (!warned.current) {
            warned.current = true;
            console.warn(
              'useSnap: selector 返回了新对象。已用浅比较挡住重渲染，但请显式传 shallowEqual（嵌套对象仍须自己比较）',
            );
          }
          return prev.value;
        }
      }

      cache.current = { has: true, value: next };
      return next;
    };
  }, [store, isEqual]);

  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
