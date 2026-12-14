// @vitest-environment happy-dom
// 坞区回执只有一份：谁最后说话就显示谁（起因见 `host/app/status.ts` 头注释）。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { publishStatus, useStatus } from '../../host/app/status.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function Probe(): React.ReactElement {
  const text = useStatus();
  return <span data-testid="s">{text ?? '（空）'}</span>;
}

const shown = (): string => document.querySelector('[data-testid="s"]')?.textContent ?? '（没渲染）';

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
  publishStatus(undefined);
});

describe('status store', () => {
  it('没说过就是空', async () => {
    await act(async () => {
      root.render(<Probe />);
    });
    expect(shown()).toBe('（空）');
  });

  it('后说的话盖住前一句（撤销那句不会一直挂着）', async () => {
    await act(async () => {
      root.render(<Probe />);
    });
    await act(async () => {
      publishStatus('已撤销上一版（157 ms）');
    });
    expect(shown()).toBe('已撤销上一版（157 ms）');
    await act(async () => {
      publishStatus('已删一块 b3（40 ms）');
    });
    expect(shown()).toBe('已删一块 b3（40 ms）');
  });

  it('可以说空（清回空态）', async () => {
    await act(async () => {
      root.render(<Probe />);
    });
    await act(async () => {
      publishStatus('已加一段 seg1');
    });
    await act(async () => {
      publishStatus(undefined);
    });
    expect(shown()).toBe('（空）');
  });
});