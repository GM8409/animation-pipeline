// @vitest-environment happy-dom
// LiveNumberField（绘画台实例面板）行为基线：即时预览、100ms 防抖落盘、失焦/回车 flush、Esc 回滚、clamp、
// 外部值回写不打断草稿、切换部件重置、单位 span。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveNumberField } from '../../host/components/ui/LiveNumberField.tsx';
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

describe('LiveNumberField', () => {
  it('输入即可预览，停手 100ms 提交一次，失焦不重复提交；非聚焦同步外部值', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<LiveNumberField value={0} onPreview={preview} onCommit={commit} label="upperArm x" testId="part-x" />);
    const el = input();
    expect(el.value).toBe('0');
    await act(async () => {
      el.focus();
      setInputValue(el, '33.456');
    });
    expect(preview).toHaveBeenCalledWith(33.456);
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(33.456);
    await act(async () => {
      el.blur();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    await render(<LiveNumberField value={33.456} onPreview={preview} onCommit={commit} label="upperArm x" testId="part-x" />);
    await render(<LiveNumberField value={40} onPreview={preview} onCommit={commit} label="upperArm x" testId="part-x" />);
    expect(el.value).toBe('40');
  });

  it('失焦 / 回车在防抖前立即 flush，之后定时器不再二次提交', async () => {
    const commit = vi.fn();
    await render(<LiveNumberField value={0} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '12.5');
      el.blur();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(12.5);
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(commit).toHaveBeenCalledTimes(1);

    const commit2 = vi.fn();
    await render(<LiveNumberField value={0} onCommit={commit2} />);
    const el2 = input();
    await act(async () => {
      el2.focus();
      setInputValue(el2, '6');
      pressKey(el2, 'Enter');
    });
    expect(commit2).toHaveBeenCalledTimes(1);
    expect(commit2).toHaveBeenCalledWith(6);
  });

  it('Esc 回滚到聚焦时的值并撤预览，不提交', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<LiveNumberField value={0} onPreview={preview} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '44.4');
    });
    expect(preview).toHaveBeenLastCalledWith(44.4);
    await act(async () => {
      pressKey(el, 'Escape');
    });
    expect(preview).toHaveBeenLastCalledWith(0);
    expect(el.value).toBe('0');
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it('空值失焦恢复当前值不提交', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<LiveNumberField value={0} onPreview={preview} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '');
    });
    await act(async () => {
      el.blur();
    });
    expect(el.value).toBe('0');
    expect(commit).not.toHaveBeenCalled();
  });

  it('min 在解析时 clamp：输入中间态留在 DOM，预览/提交/失焦写整理值', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<LiveNumberField value={5} min={1} onPreview={preview} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '0');
    });
    expect(el.value).toBe('0');
    expect(preview).toHaveBeenLastCalledWith(1);
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(commit).toHaveBeenLastCalledWith(1);
    await act(async () => {
      el.blur();
    });
    expect(el.value).toBe('1');
  });

  it('聚焦期间外部值不覆盖草稿；非聚焦回写；label/testId 变化清掉旧草稿和定时器', async () => {
    const preview = vi.fn();
    const commit = vi.fn();
    await render(<LiveNumberField value={1} onPreview={preview} onCommit={commit} label="a x" testId="a-x" />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '8');
    });
    await render(<LiveNumberField value={9} onPreview={preview} onCommit={commit} label="a x" testId="a-x" />);
    expect(el.value).toBe('8');
    await render(<LiveNumberField value={2} onPreview={preview} onCommit={commit} label="b x" testId="b-x" />);
    expect(el.value).toBe('2');
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(commit).not.toHaveBeenCalled();

    // 非聚焦外部回写
    await act(async () => {
      el.blur();
    });
    await render(<LiveNumberField value={7} onPreview={preview} onCommit={commit} label="b x" testId="b-x" />);
    expect(el.value).toBe('7');
  });

  it('属性 / 单位 span 样式与 NumberField 一致', async () => {
    await render(
      <LiveNumberField
        value={120}
        onCommit={vi.fn()}
        label="upperArm w"
        testId="part-w"
        step={5}
        min={1}
        unit="w"
      />,
    );
    const el = input();
    expect(el.getAttribute('aria-label')).toBe('upperArm w');
    expect(el.getAttribute('data-testid')).toBe('part-w');
    expect(el.getAttribute('step')).toBe('5');
    // 现状：LiveNumberField 的 min 只在 parse 时 clamp，不写到原生 input 上（无 min 属性）。
    expect(el.getAttribute('min')).toBeNull();
    expect(el.getAttribute('inputmode')).toBe('decimal');
    expect(el.style.width).toBe('100%');
    expect(el.style.minWidth).toMatch(/^0(px)?$/);
    const wrap = host.querySelector('span');
    expect(wrap?.style.display).toBe('inline-flex');
    expect(wrap?.style.flex).toBe('1 1 0px');
    expect(wrap?.style.width).toBe('auto');
    const unit = wrap?.querySelector('span');
    expect(unit?.textContent).toBe('w');
    expect(unit?.style.width).toBe('auto');
    expect(['none', '0 0 auto']).toContain(unit?.style.flex);
    expect(unit?.style.fontSize).toBe('9.5px');
    expect(['rgb(109, 120, 135)', '#6d7887']).toContain(unit?.style.color);
  });
});