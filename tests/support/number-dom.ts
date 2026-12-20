// 数值输入组件行为测试的 DOM 小工具：直接改原生 value 再派发 input（React 受控输入也认这条路径）。
export function setInputValue(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter === undefined) throw new Error('HTMLInputElement value setter 不可用');
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function pressKey(el: HTMLElement, key: string): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}