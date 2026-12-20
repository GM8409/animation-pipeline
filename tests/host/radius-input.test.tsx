// @vitest-environment happy-dom
// RadiusInput（绘画台影响半径）行为基线：原生 number 非受控、输入即 onLive(clamp)、失焦整理+onEnd、
// Esc 回滚开始值、null 多值占位、min/step 属性、外部 w 回写不打断聚焦草稿。
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadiusInput } from '../../host/paint/docks/RadiusInput.tsx';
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

describe('RadiusInput', () => {
  it('基础属性：class num、min/step、null 多值占位、disabled/title/testId', async () => {
    const props = { testId: 'r', title: '半径', onLive: vi.fn() };
    await render(<RadiusInput {...props} value={0.35} />);
    let el = input();
    expect(el.className).toBe('num');
    expect(el.getAttribute('type')).toBe('number');
    expect(el.getAttribute('min')).toBe('0');
    expect(el.getAttribute('step')).toBe('0.1');
    expect(el.getAttribute('data-testid')).toBe('r');
    expect(el.getAttribute('title')).toBe('半径');
    expect(el.value).toBe('0.35');
    expect(host.querySelector('span')).toBeNull();

    await render(<RadiusInput {...props} value={null} placeholder="多值" disabled />);
    el = input();
    expect(el.value).toBe('');
    expect(el.getAttribute('placeholder')).toBe('多值');
    expect(el.disabled).toBe(true);

    await render(<RadiusInput {...props} value={1} min={2} />);
    el = input();
    expect(el.getAttribute('min')).toBe('2');
    expect(el.getAttribute('step')).toBe('0.1');
  });

  it('onInput 可解析即 onLive（含 min clamp），空输入忽略', async () => {
    const live = vi.fn();
    await render(<RadiusInput value={0} testId="r" onLive={live} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '0.35');
    });
    expect(live).toHaveBeenLastCalledWith(0.35);
    await act(async () => {
      setInputValue(el, '');
    });
    expect(live).toHaveBeenCalledTimes(1);
    await act(async () => {
      setInputValue(el, '-1');
    });
    expect(live).toHaveBeenLastCalledWith(0);
  });

  it('失焦：clamp 写回 DOM；用父级同步值时不重复 onLive，仍回调 onEnd', async () => {
    const live = vi.fn();
    const end = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState(0);
      return (
        <RadiusInput
          value={value}
          testId="r"
          onLive={(next) => {
            live(next);
            setValue(next);
          }}
          onEnd={end}
        />
      );
    }
    await render(<Wrapper />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '0.35');
    });
    expect(live).toHaveBeenCalledTimes(1);
    await act(async () => {
      el.blur();
    });
    expect(el.value).toBe('0.35');
    expect(live).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('静态 props 下失焦时 next!==value 会再发一次 onLive 并写回整理值；空/idle 不提交', async () => {
    const live = vi.fn();
    const end = vi.fn();
    await render(<RadiusInput value={0.5} min={0} testId="r" onLive={live} onEnd={end} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '-2');
    });
    expect(live).toHaveBeenLastCalledWith(0);
    await act(async () => {
      el.blur();
    });
    expect(live).toHaveBeenCalledTimes(2);
    expect(live).toHaveBeenLastCalledWith(0);
    expect(el.value).toBe('0');
    expect(end).toHaveBeenCalledTimes(1);

    live.mockClear();
    end.mockClear();
    await act(async () => {
      el.focus();
      setInputValue(el, '');
      el.blur();
    });
    expect(live).not.toHaveBeenCalled();
    expect(el.value).toBe('0.5');
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('Esc 回到聚焦开始值并 onEnd；没改动时 Esc 不 onLive', async () => {
    const live = vi.fn();
    const end = vi.fn();
    function Wrapper() {
      const [value, setValue] = useState(0.2);
      return (
        <RadiusInput
          value={value}
          testId="r"
          onLive={(next) => {
            live(next);
            setValue(next);
          }}
          onEnd={end}
        />
      );
    }
    await render(<Wrapper />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '0.7');
    });
    expect(live).toHaveBeenLastCalledWith(0.7);
    await act(async () => {
      pressKey(el, 'Escape');
    });
    expect(live).toHaveBeenLastCalledWith(0.2);
    expect(el.value).toBe('0.2');
    expect(end).toHaveBeenCalledTimes(1);

    live.mockClear();
    end.mockClear();
    await act(async () => {
      el.focus();
      pressKey(el, 'Escape');
    });
    expect(live).not.toHaveBeenCalled();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('回车走 blur 整理并 onEnd；外部 value 回写只在不聚焦时生效', async () => {
    const live = vi.fn();
    const end = vi.fn();
    await render(<RadiusInput value={1} min={0} testId="r" onLive={live} onEnd={end} />);
    const el = input();
    await act(async () => {
      el.focus();
      setInputValue(el, '-3');
      pressKey(el, 'Enter');
    });
    expect(el.value).toBe('0');
    expect(live).toHaveBeenLastCalledWith(0);
    expect(end).toHaveBeenCalledTimes(1);

    await render(<RadiusInput value={2} min={0} testId="r" onLive={live} onEnd={end} />);
    expect(el.value).toBe('2');

    await act(async () => {
      el.focus();
      setInputValue(el, '3');
    });
    await render(<RadiusInput value={9} min={0} testId="r" onLive={live} onEnd={end} />);
    expect(el.value).toBe('3');
  });
});