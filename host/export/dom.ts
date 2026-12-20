// 导出播放器的最小 DOM 助手：不引框架，构建静态骨架后再按 testid 取节点。
export function q<T extends HTMLElement = HTMLElement>(root: ParentNode, testId: string): T {
  const found = root.querySelector<T>(`[data-testid="${testId}"]`);
  if (found === null) throw new Error(`导出播放器节点缺失：${testId}`);
  return found;
}

export function query<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (found === null) throw new Error(`导出播放器节点缺失：${selector}`);
  return found;
}

/** 秒 → `m:ss`（视频条用；保留整秒，避免读数抖动）。 */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds + 1e-6));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** 秒 → `0.00s`（PPT 拍点读数用）。 */
export function formatSec(seconds: number): string {
  return `${seconds.toFixed(2)}s`;
}

/** 创建元素并设置文本/属性；用于动态列表与需要 textContent 安全赋值的内容。 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 让 root 进入/退出全屏：优先 Fullscreen API，不可用时退化为铺满视口的 faux-full 类。 */
export function bindFullscreen(
  root: HTMLElement,
  button: HTMLButtonElement,
  onChange: (full: boolean) => void,
): () => void {
  const isFull = (): boolean => document.fullscreenElement === root || root.classList.contains('faux-full');
  const sync = (): void => {
    const full = isFull();
    root.classList.toggle('faux-full', full && document.fullscreenElement !== root);
    onChange(full);
  };
  const toggle = (): void => {
    if (document.fullscreenElement === root) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (root.classList.contains('faux-full')) {
      root.classList.remove('faux-full');
      sync();
      return;
    }
    if (typeof root.requestFullscreen === 'function') {
      void root.requestFullscreen().catch(() => {
        root.classList.add('faux-full');
        sync();
      });
      return;
    }
    root.classList.add('faux-full');
    sync();
  };
  button.addEventListener('click', toggle);
  document.addEventListener('fullscreenchange', sync);
  return () => {
    button.removeEventListener('click', toggle);
    document.removeEventListener('fullscreenchange', sync);
  };
}