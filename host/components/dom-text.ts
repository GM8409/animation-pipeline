// 命令式写一段文字（播放中的时钟、以后任何"每帧改一个字"的读数）。
//
// **为什么不用 `el.textContent = ...`**：`textContent` 的 setter 会把所有子节点删掉、
// 插入一个**新的** Text 节点。而 React 的 fiber 里记着的还是旧节点——之后 React 再渲染时，
// 它把新文字写进那个**已经脱离文档**的旧节点，屏幕上的数字就永远停在最后一次旁路写的值上。
//
// 症状（2026-12-16 手测撞到）：播一次 → 暂停 → 点时间轴 / 点段名，画布跟着跳了、
// 时钟数字不动，人以为 seek 坏了。实际上 `store.t` 变了、画布也重画了，只有那串文字死了。
//
// 所以：**永远改同一个 Text 节点的 `nodeValue`**，组件那边不渲染任何 children。
import { useCallback, useEffect, useRef } from 'react';

export function writeText(el: HTMLElement | null, cache: { current: Text | null }, text: string): void {
  if (el === null) return;
  const node = cache.current;
  // `parentNode` 变了 = React（或别处）把节点换掉了：重新挂一个，别往孤儿节点里写。
  if (node === null || node.parentNode !== el) {
    const fresh = document.createTextNode(text);
    el.replaceChildren(fresh);
    cache.current = fresh;
    return;
  }
  if (node.nodeValue !== text) node.nodeValue = text;
}

/** React 这边的一小把：`attach` 给 `ref`，`write` 给旁路。两者都只碰 ref，身份稳定。 */
export interface DomTextHandle {
  readonly attach: (el: HTMLElement | null) => void;
  readonly write: (text: string) => void;
}

export function useDomText(): DomTextHandle {
  const el = useRef<HTMLElement | null>(null);
  const node = useRef<Text | null>(null);
  const attach = useCallback((next: HTMLElement | null) => {
    el.current = next;
    node.current = null;
  }, []);
  const write = useCallback((text: string) => writeText(el.current, node, text), []);
  return { attach, write };
}

/**
 * 一个"由 React 与旁路共同维护"的读数：每次渲染后按 `text` 校正一次，
 * 播放中由调用方拿 `write` 每帧写（写的是同一个 Text 节点）。
 */
export function useDomClock(text: string): DomTextHandle {
  const handle = useDomText();
  const { write } = handle;
  useEffect(() => write(text), [write, text]);
  return handle;
}