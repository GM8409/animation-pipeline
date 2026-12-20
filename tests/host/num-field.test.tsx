// @vitest-environment happy-dom
// NumField（剪辑区右侧面板）行为基线：输入即预览、防抖落盘、失焦/回车 flush、Esc 撤销、拒绝回滚、仅预览回执。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumField } from '../../host/clip/NumField.tsx';
import { pressKey, setInputValue } from '../support/number-dom.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  vi.useFakeTimers();
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => {
    root.render(node);
  });
}

function input(): HTMLInputElement {
  const el = host.querySelector('input');
  if (el === null) throw new Error('没有 input');
  return el;
}

describe('NumField', () => {
  it('输入每个可解析值立即 onPreview，停手 100ms 才 onCommit 一次', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<NumField value={2} onPreview={preview} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '2.5');
    });
    expect(preview).toHaveBeenLastCalledWith(2.5);
    expect(commit).not.toHaveBeenCalled();
    expect(el.value).toBe('2.5');
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(2.5);
  });

  it('失焦 / 回车立即 flush 最新值，且不重复提交', async () => {
    const commit = vi.fn();
    await render(<NumField value={2} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '3.25');
    });
    await act(async () => {
      el.blur();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(3.25);
    expect(el.value).toBe('3.25');
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(commit).toHaveBeenCalledTimes(1);

    const commit2 = vi.fn();
    await render(<NumField value={3.25} onCommit={commit2} />);
    const el2 = input();
    await act(async () => {
      el2.focus();
      setInputValue(el2, '1.5');
      pressKey(el2, 'Enter');
    });
    expect(commit2).toHaveBeenCalledTimes(1);
    expect(commit2).toHaveBeenCalledWith(1.5);
  });

  it('Esc 撤掉未落盘预览并恢复聚焦前显示，不提交', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    const cancel = vi.fn();
    await render(<NumField value={2} onPreview={preview} onCommit={commit} onCancel={cancel} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '4.2');
      pressKey(el, 'Escape');
    });
    expect(preview).toHaveBeenLastCalledWith(4.2);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
    expect(el.value).toBe('2');
  });

  it('聚焦期间外部值不覆盖草稿；非聚焦时外部值回写同步', async () => {
    await render(<NumField value={2} onCommit={vi.fn()} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '7.7');
    });
    await render(<NumField value={5} onCommit={vi.fn()} />);
    expect(el.value).toBe('7.7');
    await act(async () => {
      el.blur();
    });
    // 失焦后 value=5 的外部回写由 effect 同步（blur 自己先按 baseValue=2 落值）
    expect(el.value).toBe('7.7');
    await render(<NumField value={9} onCommit={vi.fn()} />);
    expect(el.value).toBe('9');
  });

  it('空输入 / 非法输入不预览不提交，失焦回到基线值', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<NumField value={2} onPreview={preview} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '');
    });
    expect(preview).not.toHaveBeenCalled();
    await act(async () => {
      el.blur();
    });
    expect(commit).not.toHaveBeenCalled();
    expect(el.value).toBe('2');
  });

  it('onCommit 返回 false：撤预览、回滚显示、不推进基线', async () => {
    const preview = vi.fn();
    const cancel = vi.fn();
    const commit = vi.fn(() => false);
    await render(<NumField value={2} onPreview={preview} onCommit={commit} onCancel={cancel} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '99');
    });
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(commit).toHaveBeenCalledWith(99);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(el.value).toBe('2');
  });

  it("onCommit 返回 'preview'：保留用户数，Esc 仍可撤掉未落盘预览", async () => {
    const cancel = vi.fn();
    const commit = vi.fn(() => 'preview' as const);
    await render(<NumField value={2} onCommit={commit} onCancel={cancel} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '4');
    });
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(el.value).toBe('4');
    await act(async () => {
      pressKey(el, 'Escape');
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(el.value).toBe('2');
  });

  it('聚焦回调 onBaseline；属性与 3 位小数显示透传', async () => {
    const baseline = vi.fn();
    await render(
      <NumField
        value={1.23456}
        onCommit={vi.fn()}
        onBaseline={baseline}
        step={0.1}
        min={0}
        max={10}
        label="时长"
        testId="num-dur"
        title="提示"
      />,
    );
    const el = input();
    expect(el.value).toBe('1.235');
    expect(el.getAttribute('type')).toBe('number');
    expect(el.getAttribute('inputmode')).toBe('decimal');
    expect(el.getAttribute('aria-label')).toBe('时长');
    expect(el.getAttribute('data-testid')).toBe('num-dur');
    expect(el.getAttribute('title')).toBe('提示');
    expect(el.getAttribute('step')).toBe('0.1');
    expect(el.getAttribute('min')).toBe('0');
    expect(el.getAttribute('max')).toBe('10');
    await act(async () => {
      el.focus();
    });
    expect(baseline).toHaveBeenCalledTimes(1);
  });
});