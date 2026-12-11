// @vitest-environment happy-dom
// B6d · 检查器：参数表（schema → 控件）+ 选中类型分派 + 整块 params 落盘
//
// 三条要一起验，因为它们共用一份事实：schema 决定"有哪些格"，坞决定"怎么显示"，
// patch 决定"改完还合不合法"。任何一环自己抄一份，就会漂。
import { describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { paramFields, writeAt, eraseAt } from '../../host/app/params';
import { patchBehavior, EditError } from '../../host/app/patch';
import { Inspector } from '../../host/app/docks/Inspector';
import { dispatchSession } from '../../host/app/commands';
import { timelineStore } from '../../host/app/state';
import type { Clip } from '../../contract/schema/clip';
import { ClipSchema } from '../../contract/schema/clip';

// React 19 的 act 只在"知道自己被 act 着"时才同步刷，缺这句会打一堆 stderr 警告。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 用 schema 造夹具：手写字面量最容易漏 `entry` / `exit`（第一版就漏了，tsc 把它拦下）。
const clip: Clip = ClipSchema.parse({
  id: 'c1',
  duration: 3,
  entry: [],
  exit: { kind: 'cut' },
  cam: { keys: [{ at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] },
  behaviors: [
    { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: -160, y: -100 } },
    { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 1, params: { to: { mark: 'C4', dx: 20, dy: -30 } } },
    { bid: 'b3', id: 'T:line1', action: 'type', at: 1, dur: 0.6, params: { text: 'hi' } },
    { bid: 'b4', id: 'T:line1', action: 'pose:b23', at: 1, dur: 0.5, params: { deg: 35 } },
  ],
});

describe('参数表 · schema → 字段', () => {
  it('appear：文本 + 数字 + 定长对，空值标 blank（空不是 0）', () => {
    const fields = paramFields('appear', { proto: 'card', x: 0, y: 0 });
    const byLabel = Object.fromEntries(fields.map((field) => [field.label, field]));
    expect(byLabel.proto?.kind).toBe('text');
    expect(byLabel.x).toMatchObject({ kind: 'number', value: 0, blank: false });
    expect(byLabel.depth).toMatchObject({ kind: 'number', value: null, blank: true, min: 0, max: 1 });
    expect(byLabel.opacity?.kind).toBe('pair');
  });

  it('move：嵌套对象展开成 to.x / to.mark，枚举带选项', () => {
    const fields = paramFields('move', { to: { mark: 'C4', dx: 20, dy: -30 } });
    const labels = fields.map((field) => field.label);
    expect(labels).toEqual(['to.x', 'to.y', 'to.mark', 'to.dx', 'to.dy', 'ease']);
    expect(fields.find((field) => field.label === 'to.mark')?.value).toBe('C4');
    expect(fields.find((field) => field.label === 'ease')).toMatchObject({ kind: 'enum', options: ['linear', 'inOut'], blank: true });
  });

  it('pose:<骨> 走 PoseParamsSchema；表外动作（vanish）没有面板', () => {
    expect(paramFields('pose:b23', { deg: 35 })).toMatchObject([{ label: 'deg', kind: 'number', value: 35 }]);
    expect(paramFields('vanish', {})).toEqual([]);
  });

  it('writeAt / eraseAt：不就地改，清空 = 删键', () => {
    const before = { to: { mark: 'C4', dx: 20, dy: -30 } };
    const written = writeAt(before, ['to', 'dx'], 40);
    expect(written).toEqual({ to: { mark: 'C4', dx: 40, dy: -30 } });
    expect(before.to.dx).toBe(20);
    expect(eraseAt(written, ['to', 'dx'])).toEqual({ to: { mark: 'C4', dy: -30 } });
  });
});

describe('改参数 · 落盘前过 schema', () => {
  it('合法的改：emphasize 的 level 0.5 能落', () => {
    const withEmphasis: Clip = {
      ...clip,
      behaviors: [{ bid: 'b9', id: 'A', action: 'emphasize', at: 2, dur: 0.3, params: { level: 1 } } as Clip['behaviors'][number]],
    };
    const next = patchBehavior(withEmphasis, 'b9', { params: { level: 0.5 } });
    expect(next.behaviors[0]?.params).toEqual({ level: 0.5 });
  });

  it('越界的改：level 1.5 抛 EditError，报错指到 level', () => {
    const withEmphasis: Clip = {
      ...clip,
      behaviors: [{ bid: 'b9', id: 'A', action: 'emphasize', at: 2, dur: 0.3, params: { level: 1 } } as Clip['behaviors'][number]],
    };
    expect(() => patchBehavior(withEmphasis, 'b9', { params: { level: 1.5 } })).toThrow(EditError);
    expect(() => patchBehavior(withEmphasis, 'b9', { params: { level: 1.5 } })).toThrow(/level/);
  });

  it('整块换：move.to 从 mark 换成坐标，旧的 mark 键不留', () => {
    const next = patchBehavior(clip, 'b2', { params: { to: { x: 0, y: 0 } } });
    const params = next.behaviors.find((behavior) => behavior.bid === 'b2')?.params;
    expect(params).toEqual({ to: { x: 0, y: 0 } });
  });

  it('跨字段约束只有 schema 知道：只给 move.to.x 会被拒', () => {
    expect(() => patchBehavior(clip, 'b2', { params: { to: { x: 0 } } })).toThrow(EditError);
  });

  it('表外动作不给改：vanish 的参数没有 schema', () => {
    const withVanish: Clip = {
      ...clip,
      behaviors: [{ bid: 'b8', id: 'A', action: 'vanish', at: 2, dur: 0.3, params: {} } as Clip['behaviors'][number]],
    };
    expect(() => patchBehavior(withVanish, 'b8', { params: { effect: 'fade' } })).toThrow(/不在参数表里/);
  });
});

describe('会话 · 选块与选骨', () => {
  it('select.bid 只换检查器的那一格，不动选中实例', () => {
    dispatchSession({ k: 'select', id: 'A' });
    dispatchSession({ k: 'select.bid', bid: 'b2' });
    expect(timelineStore.get().bid).toBe('b2');
    expect(timelineStore.get().selectedId).toBe('A');
  });

  it('换了选中实例：块选中被清掉（旧 bid 不属于新实例）', () => {
    dispatchSession({ k: 'select', id: 'A' });
    dispatchSession({ k: 'select.bid', bid: 'b2' });
    dispatchSession({ k: 'select', id: 'T:line1' });
    expect(timelineStore.get().bid).toBeNull();
  });

  it('select.bone：只写骨、不动对象态选中（draw 的 selectBone 不改 shapeId），块选中同时清掉', () => {
    dispatchSession({ k: 'select.clear' });
    dispatchSession({ k: 'select.bid', bid: 'b2' });
    dispatchSession({ k: 'select.bone', id: 'A', bone: 'b23' });
    expect(timelineStore.get().selection).toEqual({ shapes: [], bones: [{ instance: 'A', bone: 'b23' }] });
    // 检查器盯谁：对象态选中集是空的，只能从骨回退到它的实例。
    expect(timelineStore.get().selectedId).toBe('A');
    expect(timelineStore.get().bid).toBeNull();
  });

  it('select.bone：已有对象态选中时不被骨改写', () => {
    dispatchSession({ k: 'select', id: 'T:line1' });
    dispatchSession({ k: 'select.bone', id: 'A', bone: 'b23' });
    expect(timelineStore.get().selection.shapes).toEqual(['T:line1']);
    expect(timelineStore.get().selectedId).toBe('T:line1');
  });
});

describe('会话 · 选块与选骨（续）', () => {
  it('select.bone 之后再选实例：骨选中被清、实例成为唯一选中', () => {
    dispatchSession({ k: 'select.bone', id: 'A', bone: 'root' });
    dispatchSession({ k: 'select', id: 'T:line1' });
    expect(timelineStore.get().selection).toEqual({ shapes: ['T:line1'], bones: [] });
  });
});

let host: HTMLDivElement;
let root: Root;

const render = async (element: ReactElement) => {
  await act(async () => {
    root.render(element);
  });
};

const mount = () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
};

const unmount = async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
};

const click = async (node: Element | null) => {
  expect(node).not.toBeNull();
  await act(async () => {
    (node as HTMLElement).click();
  });
};

/** 改 `<select>` 的值：React 的 onChange 挂在 change 上，得先把 value 写进元素再派发。 */
const change = async (node: Element | null, value: string) => {
  expect(node).not.toBeNull();
  await act(async () => {
    const select = node as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
};

describe('Inspector · 三张表', () => {
  it('选中实例：默认全展开，参数格按 schema 生出来', async () => {
    mount();
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: null, onSelectBid: () => {}, onEdit: () => {} }));
    expect(document.querySelector('[data-testid="inspector-title"]')?.textContent).toContain('card');
    // A 的两块都在
    expect(document.querySelector('[data-testid="dur-b1"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="dur-b2"]')).not.toBeNull();
    // 参数格：appear 的 proto、move 的 to.mark
    expect(document.querySelector('[data-testid="p-proto"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="p-to.mark"]')).not.toBeNull();
    await unmount();
  });

  it('选中行为块：只留那一块的参数表', async () => {
    mount();
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: 'b2', onSelectBid: () => {}, onEdit: () => {} }));
    expect(document.querySelector('[data-testid="block-form-b2"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="block-form-b1"]')).toBeNull();
    await unmount();
  });

  it('选中骨：换成骨面板，deg 从 pose:<骨> 读出来', async () => {
    mount();
    const edits: unknown[] = [];
    await render(createElement(Inspector, { clip, instanceId: 'T:line1', bones: [{ instance: 'T:line1', bone: 'b23' }], bid: null, onSelectBid: () => {}, onEdit: (...args: unknown[]) => edits.push(args) }));
    expect(document.querySelector('[data-testid="bone-dock"]')?.getAttribute('data-bone')).toBe('b23');
    expect((document.querySelector('[data-testid="deg-b23"]') as HTMLInputElement).value).toBe('35');
    expect(document.querySelector('[data-testid="props-dock"]')).toBeNull();
    await unmount();
  });

  it('选中骨且能拿到原型（B7j）：显示骨长、点“＋ 子骨”把 add 交给写盘出口', async () => {
    mount();
    const calls: { kind: string; change: unknown }[] = [];
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'T:line1',
        bones: [{ instance: 'T:line1', bone: 'b23' }],
        boneKind: 'arm',
        boneLen: 120,
        onBone: (kind: string, change: unknown) => calls.push({ kind, change }),
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
      }),
    );
    expect((document.querySelector('[data-testid="len-b23"]') as HTMLInputElement).value).toBe('120');
    await click(document.querySelector('[data-testid="add-bone-b23"]'));
    expect(calls).toEqual([{ kind: 'arm', change: { k: 'add', parent: 'b23' } }]);
    await unmount();
  });

  it('拿不到原型就不给控件：没有 boneKind 时骨长与加骨按钮都不出现', async () => {
    mount();
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'T:line1',
        bones: [{ instance: 'T:line1', bone: 'b23' }],
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
      }),
    );
    expect(document.querySelector('[data-testid="len-b23"]')).toBeNull();
    expect(document.querySelector('[data-testid="add-bone-b23"]')).toBeNull();
    await unmount();
  });

  it('点块：把 bid 交给会话（点同一块再点 = 取消，回到全展开）', async () => {
    mount();
    const picked: (string | null)[] = [];
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: null, onSelectBid: (bid: string | null) => picked.push(bid), onEdit: () => {} }));
    await click(document.querySelector('[data-testid="block-b2"]'));
    expect(picked).toEqual(['b2']);
    await unmount();
  });
});

// 抄 draw `test_reparent_rejects_cycles_and_dock_select_works` 的 `#skParent`：
// 下拉的当前值 = 现在挂谁（根是 ""），改一次就交一条 `{k:'parent'}` 出去。
describe('Inspector · 父骨下拉（B8d1）', () => {
  it('选骨且给了候选：显示当前父骨，改成根 / 改成另一根都交对', async () => {
    mount();
    const calls: unknown[] = [];
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'T:line1',
        bones: [{ instance: 'T:line1', bone: 'b23' }],
        boneKind: 'arm',
        boneLen: 120,
        boneParent: { parent: 'upper', options: ['', 'upper', 'root'] },
        onBone: (...args: unknown[]) => calls.push(args),
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
      }),
    );
    const select = document.querySelector('[data-testid="parent-b23"]') as HTMLSelectElement | null;
    expect(select?.value).toBe('upper');
    expect(Array.from(select?.options ?? []).map((option) => option.value)).toEqual(['', 'upper', 'root']);
    await change(select, '');
    await change(select, 'root');
    expect(calls).toEqual([
      ['arm', { k: 'parent', bone: 'b23', parent: null }],
      ['arm', { k: 'parent', bone: 'b23', parent: 'root' }],
    ]);
    await unmount();
  });

  it('没给候选就不出现下拉（code 原型没有骨树）', async () => {
    mount();
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'T:line1',
        bones: [{ instance: 'T:line1', bone: 'b23' }],
        boneKind: 'arm',
        boneLen: 120,
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
      }),
    );
    expect(document.querySelector('[data-testid="parent-b23"]')).toBeNull();
    await unmount();
  });
});

// 抄 draw 的 `test_bound_instance_shows_binding_in_inspector`：绑了才出现绑定区（`#bindInfo`）、
// 骨名可见（`#bindBoneName`）、点解绑把骨名交出去（`#unbindBtn`）；没绑就不出现。
describe('Inspector · 绑定信息（B8c4）', () => {
  it('没绑定：不出现绑定区', async () => {
    mount();
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: null, onSelectBid: () => {}, onEdit: () => {} }));
    expect(document.querySelector('[data-testid="bind-info"]')).toBeNull();
    await unmount();
  });

  it('绑两根：列出骨名，逐根 × 与“全部解绑”各交各的', async () => {
    mount();
    const calls: [string, string | null][] = [];
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'A',
        bones: [],
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
        bindList: ['root', 'fore'],
        onUnbind: (id: string, bone: string | null) => calls.push([id, bone]),
      }),
    );
    expect(document.querySelector('[data-testid="bind-info"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="bind-bone"]')?.textContent).toBe('root、fore');
    await click(document.querySelector('[data-testid="unbind-fore"]'));
    await click(document.querySelector('[data-testid="unbind-instance"]'));
    expect(calls).toEqual([
      ['A', 'fore'],
      ['A', null],
    ]);
    await unmount();
  });

  // 2026-12-12：绑定入口从骨架面板搬到实例面板——`binds` 是实例参数（arch-1.6:53），
  // 骨名候选只有**这个实例所在素材**的那几根（todo-8:127 一素材一棵骨树）。
  it('实例面板列出这份素材的骨名，勾一根 = 交回整份 binds', async () => {
    mount();
    const calls: [string, readonly string[]][] = [];
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'A',
        bones: [],
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
        boneChoices: ['root', 'upper', 'fore'],
        bindList: ['root'],
        onBindBones: (id: string, bones: readonly string[]) => calls.push([id, bones]),
      }),
    );
    expect(document.querySelector('[data-testid="bind-choices"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="bind-root"]')?.getAttribute('data-on')).toBe('1');
    const fore = document.querySelector('[data-testid="bind-fore"] input') as HTMLInputElement | null;
    expect(fore).not.toBeNull();
    await act(async () => {
      (fore as HTMLInputElement).click();
    });
    const root = document.querySelector('[data-testid="bind-root"] input') as HTMLInputElement | null;
    await act(async () => {
      (root as HTMLInputElement).click();
    });
    expect(calls).toEqual([
      ['A', ['root', 'fore']],
      ['A', []],
    ]);
    await unmount();
  });

  it('无骨素材（拿不到候选）：不出现绑定骨区，但已绑定的解绑区照旧', async () => {
    mount();
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'A',
        bones: [],
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
        bindList: ['fore'],
      }),
    );
    expect(document.querySelector('[data-testid="bind-choices"]')).toBeNull();
    expect(document.querySelector('[data-testid="bind-info"]')).not.toBeNull();
    await unmount();
  });
});
