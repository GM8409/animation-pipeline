// @vitest-environment happy-dom
// InspectorFields 从 ClipInspector 独立成文件后的行为锁定：文字草稿提交/Esc 放弃、卡片透明度预览与落盘。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardOpacityField, TextContentField } from '../../host/clip/InspectorFields.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => {
    root.render(node);
  });
}

function setAreaValue(el: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  if (setter === undefined) throw new Error('HTMLTextAreaElement value setter 不可用');
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('TextContentField', () => {
  it('失焦时提交非空改动，Esc 放弃草稿不提交', async () => {
    const onCommit = vi.fn();
    await render(<TextContentField value="旧" onCommit={onCommit} />);
    const area = host.querySelector('textarea');
    if (area === null) throw new Error('没有 textarea');
    await act(async () => {
      setAreaValue(area, '新内容');
    });
    await act(async () => {
      area.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledWith('新内容');

    onCommit.mockClear();
    await render(<TextContentField value="旧" onCommit={onCommit} />);
    await act(async () => {
      setAreaValue(area, '不要了');
    });
    await act(async () => {
      area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      area.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('CardOpacityField', () => {
  it('0% 实心 / 100% 只留边线：0.4 透明度显示 60%，拖动预览，松手提交', async () => {
    const onPreview = vi.fn();
    const onCommit = vi.fn(() => true);
    await render(<CardOpacityField opacity={0.4} onPreview={onPreview} onCommit={onCommit} />);
    const input = host.querySelector<HTMLInputElement>('input[type="range"]');
    const label = host.querySelector('[data-testid="ci-card-opacity-val"]');
    if (input === null || label === null) throw new Error('缺少透明度控件');
    expect(label.textContent).toBe('60%');
    await act(async () => {
      input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '25');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onPreview).toHaveBeenCalledWith(0.75);
    await act(async () => {
      input.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledWith(0.75);
  });
});