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
import { Inspector as ClipInspector } from '../../host/app/docks/Inspector';
import { BonePanel } from '../../host/paint/docks/BonePanel';
import { dispatchSession } from '../../host/app/commands';
import { timelineStore } from '../../host/app/state';
import type { Clip } from '../../contract/schema/clip';
import { ClipSchema } from '../../contract/schema/clip';

// 剪辑页的 `Inspector` 不再分派骨架面板；骨架面板自己的用例还在这个文件里，
// 所以测试侧做一层显式适配：有 `bones` 就渲染 `BonePanel`，否则交给剪辑检查器。
// 这不是产品路径，只是把“剪辑页没有骨入口”和“绘画台骨面板仍有测试”分开。
const Inspector = (props: Record<string, unknown>) => {
  const bones = props.bones as readonly { bone: string }[] | undefined;
  if (bones !== undefined && bones.length > 0) {
    return createElement(BonePanel, {
      clip: props.clip,
      bone: bones[0]?.bone ?? '',
      onEdit: props.onEdit,
      status: props.status,
      path: (props.boneKind as string | null | undefined) ?? null,
      len: (props.boneLen as number | null | undefined) ?? null,
      restAng: props.boneRestAng as number | undefined,
      name: props.boneName as string | null | undefined,
      parent: props.boneParent,
      onBone: props.onBone,
      onDeleteBone: props.onDeleteBone,
      parts: props.parts,
      onBindPart: props.onBindPart,
      picked: props.picked,
      nodes: props.nodes,
      onClearPose: props.onClearPose,
    } as never);
  }
  return createElement(ClipInspector, props as never);
};

// React 19 的 act 只在"知道自己被 act 着"时才同步刷，缺这句会打一堆 stderr 警告。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 用 schema 造夹具：手写字面量最容易漏 `entry` / `exit`（第一版就漏了，tsc 把它拦下）。
const clip: Clip = ClipSchema.parse({
  id: 'c1',
  duration: 3,
  entry: [],
  exit: { kind: 'cut' },
  channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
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

  it('pose:<骨> 走 PoseParamsSchema；vanish 给出 opacity 一对；真表外动作没有面板', () => {
    expect(paramFields('pose:b23', { deg: 35 })).toMatchObject([{ label: 'deg', kind: 'number', value: 35 }]);
    expect(paramFields('vanish', {})).toMatchObject([{ label: 'opacity', kind: 'pair', blank: true }]);
    expect(paramFields('pulse', {})).toEqual([]);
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

  it('表外动作不给改：pulse 的参数没有 schema', () => {
    const withPulse: Clip = {
      ...clip,
      behaviors: [{ bid: 'b8', id: 'A', action: 'pulse', at: 2, dur: 0.3, params: {} } as Clip['behaviors'][number]],
    };
    expect(() => patchBehavior(withPulse, 'b8', { params: { effect: 'fade' } })).toThrow(/不在参数表里/);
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
  it('选中实例：默认只列块头，点开哪块才展开哪块的参数格', async () => {
    mount();
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: null, onSelectBid: () => {}, onEdit: () => {} }));
    expect(document.querySelector('[data-testid="inspector-title"]')?.textContent).toContain('card');
    // A 的两块头部都在，参数默认收起（2026-12-15：五块一起摊开时人找不到刚加的那条）
    expect(document.querySelector('[data-testid="block-b1"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="block-b2"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="dur-b1"]')).toBeNull();
    expect(document.querySelector('[data-testid="dur-b2"]')).toBeNull();

    // 点开 b1：appear 的 proto 出现；b2 的 to.mark 不出现
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: 'b1', onSelectBid: () => {}, onEdit: () => {} }));
    expect(document.querySelector('[data-testid="dur-b1"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="p-proto"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="p-to.mark"]')).toBeNull();

    // 换开 b2：move 的 to.mark 出现
    await render(createElement(Inspector, { clip, instanceId: 'A', bones: [], bid: 'b2', onSelectBid: () => {}, onEdit: () => {} }));
    expect(document.querySelector('[data-testid="p-to.mark"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="p-proto"]')).toBeNull();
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

  it('点块：把 bid 交给会话（点同一块再点 = 取消，全部收起）', async () => {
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

// 2026-12-12 · 绑定回到**素材**侧（`part.bone`，draw 的 `shape.binds`）：入口在骨架面板，
// 列的是"这份素材的部件各挂哪根骨"。剪辑侧（实例面板）不再出现任何骨名——那是职责线。
describe('BonePanel · 部件绑定（素材事实）', () => {
  const parts = [
    { id: 'upperArm', bone: 'upper' },
    { id: 'foreArm', bone: null },
  ];

  it('列出部件与各自的骨；没绑的给"绑到 <骨>"，已绑的给"解绑"', async () => {
    mount();
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'A',
        bones: [{ instance: 'A', bone: 'fore' }],
        boneKind: 'arm',
        boneLen: 100,
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
        parts,
        onBindPart: () => {},
      }),
    );
    expect(document.querySelector('[data-testid="part-binds"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="part-upperArm"]')?.getAttribute('data-bone')).toBe('upper');
    expect(document.querySelector('[data-testid="bind-part-foreArm"]')?.textContent).toContain('绑到 fore');
    expect(document.querySelector('[data-testid="unbind-part-upperArm"]')).toBeNull();
    await unmount();
  });

  it('点"绑到 <骨>"交回 (kind, part, bone)；对已绑在本骨上的部件交回 null', async () => {
    mount();
    const calls: [string, string, string | null][] = [];
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'A',
        bones: [{ instance: 'A', bone: 'fore' }],
        boneKind: 'arm',
        boneLen: 100,
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
        parts: [
          { id: 'foreArm', bone: 'fore' },
          { id: 'upperArm', bone: null },
        ],
        onBindPart: (kind: string, part: string, bone: string | null) => calls.push([kind, part, bone]),
      }),
    );
    await click(document.querySelector('[data-testid="unbind-part-foreArm"]'));
    await click(document.querySelector('[data-testid="bind-part-upperArm"]'));
    expect(calls).toEqual([
      ['arm', 'foreArm', null],
      ['arm', 'upperArm', 'fore'],
    ]);
    await unmount();
  });

  it('拿不到原型（不给 parts）：不出现部件区，别的控件照旧', async () => {
    mount();
    await render(
      createElement(Inspector, {
        clip,
        instanceId: 'A',
        bones: [{ instance: 'A', bone: 'root' }],
        boneKind: 'arm',
        boneLen: 0,
        bid: null,
        onSelectBid: () => {},
        onEdit: () => {},
      }),
    );
    expect(document.querySelector('[data-testid="part-binds"]')).toBeNull();
    expect(document.querySelector('[data-testid="bone-dock"]')).not.toBeNull();
    await unmount();
  });
});

// 2026-12-12 · F7：骨架坞补齐 draw 的 `#skAng` / `boneNameInp` / `#skPoseReset` / `reparentChildren`
describe('BonePanel · 静息角 / 骨名 / 复位姿态 / 批量换父（F7）', () => {
  const bases = {
    clip,
    instanceId: 'A',
    bones: [{ instance: 'A', bone: 'fore' }],
    boneKind: 'arm',
    boneLen: 100,
    bid: null as string | null,
    onSelectBid: () => {},
    onEdit: () => {},
  };
  const nodes = [
    { id: 'root', parent: null, depth: 0, len: 0, ang: 0, name: null },
    { id: 'fore', parent: 'root', depth: 1, len: 100, ang: 30, name: '前臂' },
  ];
  /** 打字：非受控输入要先把 value 写进元素（用原型 setter），再派发 input 让 React 记 draft。 */
  const type = async (node: Element | null, value: string) => {
    expect(node).not.toBeNull();
    await act(async () => {
      const input = node as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  /** 离焦才提交（`NumberInput` / `TextInput` 的纪律）。React 19 的 onBlur 挂在 focusout 上。 */
  const blur = async (node: Element | null) => {
    expect(node).not.toBeNull();
    await act(async () => {
      (node as HTMLElement).dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
  };

  it('静息角与骨名：读出原型里的值，改完交回 `(kind, {k:\'ang\'|\'name\'})`', async () => {
    mount();
    const changes: unknown[] = [];
    await render(
      createElement(Inspector, {
        ...bases,
        boneRestAng: 30,
        boneName: '前臂',
        nodes,
        onBone: (_kind: string, change: unknown) => changes.push(change),
      }),
    );
    const ang = document.querySelector('[data-testid="ang-fore"]') as HTMLInputElement | null;
    expect(ang?.value).toBe('30');
    const name = document.querySelector('[data-testid="name-fore"]') as HTMLInputElement | null;
    expect(name?.value).toBe('前臂');
    await type(ang, '45');
    await blur(ang);
    await type(name, '小臂');
    await blur(name);
    expect(changes).toEqual([
      { k: 'ang', bone: 'fore', ang: 45 },
      { k: 'name', bone: 'fore', name: '小臂' },
    ]);
    await unmount();
  });

  it('复位姿态：点一下就交回（删这一段全部 pose 块由壳去做）', async () => {
    mount();
    let n = 0;
    await render(createElement(Inspector, { ...bases, onClearPose: () => (n += 1) }));
    await click(document.querySelector('[data-testid="pose-reset"]'));
    expect(n).toBe(1);
    await unmount();
  });

  it('多选两根骨：换成批量面，选父 → “挂过去”交回 parentAll', async () => {
    mount();
    const changes: unknown[] = [];
    await render(
      createElement(Inspector, {
        ...bases,
        bones: [
          { instance: 'A', bone: 'root' },
          { instance: 'A', bone: 'fore' },
        ],
        picked: [
          { instance: 'A', bone: 'root' },
          { instance: 'A', bone: 'fore' },
        ],
        nodes,
        onBone: (_kind: string, change: unknown) => changes.push(change),
      }),
    );
    expect(document.querySelector('[data-testid="bone-dock"]')?.getAttribute('data-many')).toBe('1');
    const select = document.querySelector('[data-testid="parent-all-select"]') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    // 候选里没有选中集自己（挂到自己下必成环）
    expect([...(select?.options ?? [])].map((option) => option.value)).toEqual(['']);
    await change(select, '');
    await click(document.querySelector('[data-testid="parent-all-apply"]'));
    expect(changes).toEqual([{ k: 'parentAll', bones: ['root', 'fore'], parent: null }]);
    await unmount();
  });
});
