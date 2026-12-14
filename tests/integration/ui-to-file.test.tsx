// @vitest-environment happy-dom
// B3c · 坞里的改动怎么变成一次回调（不碰网络、不碰 writer）
//
// 这一层的验收点是**边界**：坞只交 `(clipId, bid, patch)`，不自己算文件、不自己写盘。
// 所以这里断言的是回调参数，而不是磁盘。真落盘在 patch-to-file.test.ts。
//
// 两条容易漏的行为：`Esc` 必须撤销（非受控输入不回滚，用户会以为键坏了）、
// `at` 输负数必须被夹到 0（schema 也不收负，夹在最近的地方，错误提示才不绕路）。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { validate } from '../../contract/validate';
import { Inspector } from '../../host/app/docks/Inspector';
import type { BehaviorPatch } from '../../host/app/patch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const clipOf = (behaviors: unknown[]): Clip => {
  const raw = {
    id: 'c1',
    duration: 5,
    entry: [],
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  };
  const result = validate(ClipSchema, raw, 'clips/c1.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const clip = clipOf([
  { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
  { bid: 'b2', id: 'A', action: 'move', at: 2, dur: 1, params: { to: { x: 10, y: 0 } } },
  { bid: 'b3', id: 'B', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
]);

/** 非受控输入：绕开 React 的 value 追踪要先用原型 setter 写，再派发 input。 */
const typeInto = (input: HTMLInputElement, text: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter === undefined) throw new Error('拿不到原生 value setter');
  setter.call(input, text);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

const inputById = (id: string): HTMLInputElement => {
  const found = document.querySelector<HTMLInputElement>(`[data-testid="${id}"]`);
  if (found === null) throw new Error(`没有 ${id}`);
  return found;
};

/**
 * React 19 的 `onBlur` 挂在 `focusout` 上（focus/blur 不冒泡，React 从 17 起就用
 * 冒泡的 `focusout` 做委托）。派发 `blur` 在 happy-dom 里会被静默丢掉——第一版就是这样红的两条。
 */
const blur = (input: HTMLInputElement): void => {
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
};

let host: HTMLDivElement;
let root: Root;

/** B6d：检查器多三个会话参数（骨、选中的块、选块回调），这组用例只关心"改值 → 派 patch"。 */
const dockProps = { bones: [], bid: null, onSelectBid: () => {} } as const;
/** 参数默认收起（点开哪块展开哪块，2026-12-15）：要操作某块的输入框，就得把它设成选中。 */
const opened = (bid: string) => ({ ...dockProps, bid });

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

describe('Inspector · 空态', () => {
  it('没选中实例：说下一步做什么', async () => {
    await act(async () => {
      root.render(<Inspector {...dockProps} clip={clip} instanceId={null} onEdit={() => {}} />);
    });
    expect(host.textContent).toContain('点画布上的实例');
    expect(document.querySelector('[data-testid="props-dock"]')).toBeNull();
  });

  it('选中了但这一段没有它的块：点名实例，说清它在别的段', async () => {
    await act(async () => {
      root.render(<Inspector {...dockProps} clip={clip} instanceId="Z" onEdit={() => {}} />);
    });
    expect(host.textContent).toContain('Z');
    // 2026-12-16：这句话从"这一段里没有行为块"改成"不在这一段（它在别的段里）"。
    // 原句在换段之后也成立，读起来像数据丢了；挑了"它在别的段"这个更强的判断，人知道该回哪去。
    expect(host.textContent).toContain('不在这一段');
    expect(document.querySelector('[data-testid="props-dock"]')).toBeNull();
  });
});

describe('Inspector · 改值', () => {
  it('只列选中实例的块：A 有 2 条，B 的不出现；参数默认收起', async () => {
    await act(async () => {
      root.render(<Inspector {...dockProps} clip={clip} instanceId="A" onEdit={() => {}} />);
    });
    const dock = document.querySelector('[data-testid="props-dock"]');
    expect(dock?.getAttribute('data-count')).toBe('2');
    // 折叠口径：块的头部都在，输入框一个都不展开（否则五块一起摊开，人找不到刚加的那条）
    expect(document.querySelector('[data-testid="block-b1"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="block-b2"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="dur-b1"]')).toBeNull();
    expect(document.querySelector('[data-testid="dur-b2"]')).toBeNull();
    expect(document.querySelector('[data-testid="dur-b3"]')).toBeNull();

    // 点开 b1：只有 b1 的参数展开
    await act(async () => {
      root.render(<Inspector {...opened('b1')} clip={clip} instanceId="A" onEdit={() => {}} />);
    });
    expect(inputById('dur-b1').value).toBe('0.4');
    expect(document.querySelector('[data-testid="dur-b2"]')).toBeNull();
  });

  it('点开 emphasize / point 的块：明说"画面上看不出来"', async () => {
    // demo 的 outro 有 emphasize、body 有 point，两种都只进账本。不说一句，人改完参数看画面纹丝不动。
    const quiet = clipOf([
      { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
      { bid: 'b2', id: 'A', action: 'emphasize', at: 1, dur: 0.4, params: {} },
    ]);
    await act(async () => {
      root.render(<Inspector {...opened('b2')} clip={quiet} instanceId="A" onEdit={() => {}} />);
    });
    expect(document.querySelector('[data-testid="no-picture-b2"]')).not.toBeNull();
    // 有画面的块不该挂这条
    await act(async () => {
      root.render(<Inspector {...opened('b1')} clip={quiet} instanceId="A" onEdit={() => {}} />);
    });
    expect(document.querySelector('[data-testid="no-picture-b1"]')).toBeNull();
  });

  it('改 dur 并离开输入框：回调带 clipId + bid + 只含改动的 patch', async () => {
    const calls: [string, string, BehaviorPatch][] = [];
    await act(async () => {
      root.render(<Inspector {...opened('b2')} clip={clip} instanceId="A" onEdit={(...args) => calls.push(args)} />);
    });
    const input = inputById('dur-b2');
    await act(async () => {
      typeInto(input, '2.5');
      blur(input);
    });
    expect(calls).toEqual([['c1', 'b2', { dur: 2.5 }]]);
  });

  it('改完值没变：不发（避免一次无意义的写盘）', async () => {
    const calls: unknown[] = [];
    await act(async () => {
      root.render(<Inspector {...opened('b2')} clip={clip} instanceId="A" onEdit={(...args) => calls.push(args)} />);
    });
    const input = inputById('dur-b2');
    await act(async () => {
      typeInto(input, '1');
      blur(input);
    });
    expect(calls).toEqual([]);
  });

  it('Esc 撤销：不发，输入框回到原值', async () => {
    const calls: unknown[] = [];
    await act(async () => {
      root.render(<Inspector {...opened('b2')} clip={clip} instanceId="A" onEdit={(...args) => calls.push(args)} />);
    });
    const input = inputById('dur-b2');
    await act(async () => {
      typeInto(input, '9');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(calls).toEqual([]);
    expect(input.value).toBe('1');
  });

  it('at 输负数：夹到 0 再发，负值进不了 patch', async () => {
    const calls: [string, string, BehaviorPatch][] = [];
    await act(async () => {
      root.render(<Inspector {...opened('b2')} clip={clip} instanceId="A" onEdit={(...args) => calls.push(args)} />);
    });
    const input = inputById('at-b2');
    await act(async () => {
      typeInto(input, '-3');
      blur(input);
    });
    expect(calls).toEqual([['c1', 'b2', { at: 0 }]]);
  });
});
