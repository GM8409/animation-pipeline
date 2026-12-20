// @vitest-environment happy-dom
// NumberField（绘画台骨架字段）行为基线：非受控、提交才发、min clamp、Esc 撤销、外部值变化重挂、单位 span。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumberField } from '../../host/components/ui/NumberField.tsx';
import { pressKey, setInputValue } from '../support/number-dom.ts';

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

function input(): HTMLInputElement {
  const el = host.querySelector('input');
  if (el === null) throw new Error('没有 input');
  return el;
}

describe('NumberField', () => {
  it('非受控 defaultValue 两位小数；输入不提交，失焦 / 回车才提交', async () => {
    const commit = vi.fn();
    await render(<NumberField value={45.930168} onCommit={commit} />);
    const el = input();
    expect(el.value).toBe('45.93');
    await act(async () => {
      el.focus();
      setInputValue(el, '130.555');
    });
    expect(commit).not.toHaveBeenCalled();
    expect(el.value).toBe('130.555');
    await act(async () => {
      el.blur();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(130.555);

    const commit2 = vi.fn();
    await render(<NumberField value={45.93} onCommit={commit2} />);
    const el2 = input();
    await act(async () => {
      el2.focus();
      setInputValue(el2, '50');
      pressKey(el2, 'Enter');
    });
    expect(commit2).toHaveBeenCalledTimes(1);
    expect(commit2).toHaveBeenCalledWith(50);
  });

  it('min 在提交时原地 clamp；clamp 后等于当前值不提交', async () => {
    const commit = vi.fn();
    await render(<NumberField value={10} min={0} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '-5');
      el.blur();
    });
    expect(commit).toHaveBeenCalledWith(0);

    const commit2 = vi.fn();
    await render(<NumberField value={0} min={0} onCommit={commit2} />);
    const el2 = input();
    await act(async () => {
      el2.focus();
      setInputValue(el2, '-5');
      el2.blur();
    });
    expect(commit2).not.toHaveBeenCalled();
  });

  it('Esc 恢复当前值且不提交', async () => {
    const commit = vi.fn();
    await render(<NumberField value={120} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '150');
      pressKey(el, 'Escape');
    });
    expect(el.value).toBe('120');
    await act(async () => {
      el.blur();
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it('空值草稿失焦：当前实现按 Number("")=0 走 clamp 提交（现状 quirk）；外部值变化重挂恢复', async () => {
    const commit = vi.fn();
    await render(<NumberField value={120} min={0} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '');
      el.blur();
    });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(0);
    expect(el.value).toBe('');
    await render(<NumberField value={121} min={0} onCommit={commit} />);
    expect(input().value).toBe('121');
  });

  it('外部 value 变化用 key 重挂输入框并写回新值', async () => {
    const commit = vi.fn();
    await render(<NumberField value={120} onCommit={commit} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '999');
    });
    await render(<NumberField value={120} onCommit={commit} />);
    expect(input().value).toBe('999');
    await render(<NumberField value={125} onCommit={commit} />);
    expect(input().value).toBe('125');
  });

  it('属性透传；单位 span 用 width:auto/flex:none/9.5px/#6d7887，外层 inline-flex', async () => {
    await render(
      <NumberField
        value={120}
        onCommit={vi.fn()}
        label="upper 骨长"
        testId="len-upper"
        step={5}
        min={0}
        unit="px"
      />,
    );
    const el = input();
    expect(el.getAttribute('type')).toBe('number');
    expect(el.getAttribute('inputmode')).toBe('decimal');
    expect(el.getAttribute('aria-label')).toBe('upper 骨长');
    expect(el.getAttribute('data-testid')).toBe('len-upper');
    expect(el.getAttribute('step')).toBe('5');
    // 现状：NumberField 的 min 只用于提交时 clamp，不写到原生 input 上（无 min 属性）。
    expect(el.getAttribute('min')).toBeNull();
    expect(el.style.width).toBe('100%');
    expect(el.style.minWidth).toMatch(/^0(px)?$/);
    const wrap = host.querySelector('span');
    expect(wrap).not.toBeNull();
    expect(wrap?.style.display).toBe('inline-flex');
    expect(wrap?.style.alignItems).toBe('center');
    expect(wrap?.style.gap).toBe('3px');
    expect(wrap?.style.flex).toBe('1 1 0px');
    expect(wrap?.style.minWidth).toMatch(/^0(px)?$/);
    expect(wrap?.style.width).toBe('auto');
    const unit = wrap?.querySelector('span');
    expect(unit?.textContent).toBe('px');
    expect(unit?.style.width).toBe('auto');
    expect(['none', '0 0 auto']).toContain(unit?.style.flex);
    expect(unit?.style.fontSize).toBe('9.5px');
    expect(['rgb(109, 120, 135)', '#6d7887']).toContain(unit?.style.color);

    await render(<NumberField value={120} onCommit={vi.fn()} />);
    expect(host.querySelector('span span')).toBeNull();
  });
});