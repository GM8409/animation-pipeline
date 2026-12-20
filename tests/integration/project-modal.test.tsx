// @vitest-environment happy-dom
// B3d · 路径面板：四种模式共用一套控件
//
// 这里**不启动 writer**：面板的全部输入输出就是 HTTP（`/fs` `/init` `/export`），
// 假几份响应就能把四种模式的分支走完。真 writer 的拒法（非空目录 409、目标在工程里）
// 已经由 `tests/projectops/*` 验过——面板要做的是"把原话显示出来"，不是重判一次。
//
// 一条反例检查写在这：**源码里不许出现 `showDirectoryPicker`**（门禁也拉黑，
// 但那道门禁只看字符串，这里连"用意"一起钉住）。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectModal } from '../../host/app/ProjectModal';
import { rememberRecentProject } from '../../host/recent-projects';
import { clearWriterAmbient } from '../support/writer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const json = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
});

const listing = (over: Record<string, unknown> = {}) => ({
  ok: true,
  path: 'E:/work',
  parent: 'E:/',
  isProject: false,
  canInit: false,
  entries: [
    { name: 'demo', hasProject: true },
    { name: 'empty', hasProject: false },
  ],
  ...over,
});

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const el = (testId: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

const render = async (
  props: { root?: string | null; onOpen?: (root: string) => void; onClose?: () => void } = {},
): Promise<string[]> => {
  const opened: string[] = [];
  await act(async () => {
    root.render(
      <ProjectModal
        root={props.root ?? null}
        onOpen={props.onOpen ?? ((next) => opened.push(next))}
        onClose={props.onClose}
      />,
    );
  });
  await flush();
  return opened;
};

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  // 面板渲染时 `readWriter()` 取环境地址：清掉上一个文件的残留，别让它混进 /fs 的 base。
  clearWriterAmbient();
  window.localStorage.clear();
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

describe('打开模式', () => {
  it('首屏列目录：有工程的带 ▣，没工程的是 ▸', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    await render();
    expect(el('cwd')?.textContent).toBe('E:/work');
    expect(el('dir-demo')?.getAttribute('data-project')).toBe('1');
    expect(el('dir-empty')?.getAttribute('data-project')).toBe('0');
    // 当前目录不是工程 → 只提示，不给"打开这个工程"
    expect(el('open-here')).toBeNull();
    expect(host.textContent).toContain('这里还不是工程');
  });

  it('点带 ▣ 的目录：直接打开（不进目录）', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    const opened = await render();
    await act(async () => {
      el('dir-demo')?.click();
    });
    expect(opened).toEqual(['E:/work/demo']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('点普通目录：进下一级，列表按新路径重新列', async () => {
    fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      return json(url.includes('empty') ? listing({ path: 'E:/work/empty', parent: 'E:/work', canInit: true, entries: [] }) : listing());
    });
    vi.stubGlobal('fetch', fetchMock);
    await render();
    await act(async () => {
      el('dir-empty')?.click();
    });
    await flush();
    expect(el('cwd')?.textContent).toBe('E:/work/empty');
    expect(String((fetchMock.mock.calls[1]?.[0] as string) ?? '')).toContain('path=E%3A%2Fwork%2Fempty');
  });
});

describe('新建模式', () => {
  it('目录非空：说清为什么不能建，不给按钮', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    await render();
    await act(async () => {
      el('mode-new')?.click();
    });
    expect(el('init-here')).toBeNull();
    expect(host.textContent).toContain('不是空的');
  });

  it('空目录 + 片名 → POST /init → 打开新工程', async () => {
    const calls: { url: string; body: unknown }[] = [];
    fetchMock = vi.fn(async (input: unknown, init?: { body?: string }) => {
      const url = String(input);
      calls.push({ url, body: init?.body === undefined ? null : JSON.parse(init.body) });
      if (url.endsWith('/init')) return json({ ok: true, dir: 'E:/work/empty' });
      return json(listing({ path: 'E:/work/empty', canInit: true, entries: [] }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const opened = await render();
    await act(async () => {
      el('mode-new')?.click();
    });
    const input = document.querySelector<HTMLInputElement>('input[aria-label="标题"]');
    if (input === null) throw new Error('新建模式没有片名输入框');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, '第一条片子');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      el('init-here')?.click();
    });
    await flush();
    const post = calls.find((call) => call.url.endsWith('/init'));
    expect(post?.body).toEqual({ dir: 'E:/work/empty', title: '第一条片子' });
    expect(opened).toEqual(['E:/work/empty']);
  });
});

describe('另存', () => {
  it('洗牌后不再出片：面板没有出片页签', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    await render({ root: 'E:/work/demo' });
    expect(el('mode-export')).toBeNull();
    expect(el('mode-saveAs')).not.toBeNull();
  });

  it('另存成功：mode=project，并且切到新目录继续编辑', async () => {
    const bodies: unknown[] = [];
    fetchMock = vi.fn(async (input: unknown, init?: { body?: string }) => {
      if (String(input).endsWith('/export')) {
        bodies.push(JSON.parse(init?.body ?? '{}'));
        return json({ ok: true, mode: 'project', out: 'E:/copy' });
      }
      return json(listing());
    });
    vi.stubGlobal('fetch', fetchMock);
    const opened = await render({ root: 'E:/work/demo' });
    await act(async () => {
      el('mode-saveAs')?.click();
    });
    const input = document.querySelector<HTMLInputElement>('input[aria-label="输出路径"]');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'E:/copy');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      el('export-project')?.click();
    });
    await flush();
    expect(bodies).toEqual([{ mode: 'project', out: 'E:/copy' }]);
    expect(opened).toEqual(['E:/copy']);
  });
});

describe('文件资源管理器式分区与关闭', () => {
  it('左侧有最近 / 默认工程 / 此电脑三个位置，默认停在默认工程', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    await render();
    expect(el('nav-recent')).not.toBeNull();
    expect(el('nav-default')?.getAttribute('data-on')).toBe('1');
    expect(el('nav-computer')).not.toBeNull();
    expect(el('project-modal')?.getAttribute('data-section')).toBe('default');
    // 图标都是内联 SVG（旧版关闭按钮只有文字）
    expect(el('nav-default')?.querySelector('svg')).not.toBeNull();
    expect(el('nav-computer')?.querySelector('svg')).not.toBeNull();
  });

  it('最近分区：列出 localStorage 里的最近工程，点击直接打开；空时给空态', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    const opened = await render();
    await act(async () => {
      el('nav-recent')?.click();
    });
    expect(el('recent-empty')).not.toBeNull();
    expect(el('project-modal')?.getAttribute('data-section')).toBe('recent');

    rememberRecentProject('E:/work/demo');
    await act(async () => {
      root.unmount();
    });
    root = createRoot(host);
    await render({ onOpen: (next) => opened.push(next) });
    await act(async () => {
      el('nav-recent')?.click();
    });
    expect(el('recent-demo')?.getAttribute('data-root')).toBe('E:/work/demo');
    await act(async () => {
      el('recent-demo')?.click();
    });
    expect(opened).toEqual(['E:/work/demo']);
  });

  it('此电脑分区：仍列 writer 授权目录并给边界提示', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    await render();
    await act(async () => {
      el('nav-computer')?.click();
    });
    expect(el('project-modal')?.getAttribute('data-section')).toBe('computer');
    expect(host.textContent).toContain('writer 授权');
    expect(el('dir-demo')).not.toBeNull();
  });

  it('关闭按钮在 modal 内右上角且带 SVG，点击触发 onClose', async () => {
    fetchMock = vi.fn(async () => json(listing()));
    vi.stubGlobal('fetch', fetchMock);
    let closed = 0;
    await render({ onClose: () => { closed += 1; } });
    const close = el('project-modal-close');
    expect(close).not.toBeNull();
    expect(close?.querySelector('svg')).not.toBeNull();
    expect(el('project-modal')?.contains(close)).toBe(true);
    await act(async () => {
      close?.click();
    });
    expect(closed).toBe(1);
  });
});

describe('反例：不许用浏览器的目录选择框', () => {
  it('面板源码里没有 showDirectoryPicker / webkitdirectory', () => {
    const file = path.join(process.cwd(), 'host', 'app', 'ProjectModal.tsx');
    const source = readFileSync(file, 'utf8');
    expect(source).not.toMatch(/showDirectoryPicker|webkitdirectory|showOpenFilePicker/);
  });
});
