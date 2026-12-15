// @vitest-environment happy-dom
// B8e · 绘画台的两条硬约束：它是**另一个页面**，不是剪辑页里的一个视图
//
// 1. 竖条照 draw：新建素材 / 选择素材 / 图层管理器，**没有去剪辑的出口**——素材页不知道剪辑存在；
// 2. 台面上不出现"段 / 时间轴 / 播放 / 剪辑"这些词——它们属于剪辑页，回到绘画台就是职责耦合。
import { afterEach, describe, expect, it } from 'vitest';
import { clearWriterAmbient } from '../support/writer';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { PaintDocks, PaintRail, PaintStage, PaintToolbar } from '../../host/paint/PaintChrome.tsx';
import { PrototypeSchema } from '../../contract/schema/index';
import { paintPolicy } from '../../host/paint/ops/paint-policy.ts';

const dockPolicy = paintPolicy({
  mode: 'object', editSub: 'point', skeletonTab: 'tree', tool: 'select',
  hasProject: true, hasSkeleton: true, boneCount: 1,
  selection: { shapes: 1, bones: 0 },
  partLocked: false, layerLocked: false, selectedBoneBound: false,
  layerCount: 1, hasActiveLayer: true,
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 用例里会往共享窗口写 `?writer=` 查询（只验按钮不是链接，不真读）：
// `isolate:false` 下别漏给后面的文件，跑完清环境。
afterEach(() => {
  clearWriterAmbient();
});

let host: HTMLDivElement;
let root: Root;

const mount = (element: ReturnType<typeof createElement>) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root.render(element);
  });
};

const unmount = () => {
  act(() => root.unmount());
  host.remove();
};

describe('绘画台', () => {
  it('竖条照 draw：新建素材 / 选择素材 / 图层管理器 / 去剪辑，没有模式键与工程动作', () => {
    mount(createElement(PaintRail, { open: true, view: 'assets', count: 3, onView: () => undefined, onToggle: () => undefined, onClip: () => undefined, onNewProto: () => undefined }));
    const rail = document.querySelector('[data-testid="paint-rail"]') as HTMLElement;
    // UI v2 起竖条 48 是纯图标（文字只留 title / aria-label），所以这四条按无障碍名核，
    // 不再按 textContent 核——"这四件事在不在"没变，变的是它们怎么显示。
    const nameOf = (id: string): string | null => rail.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-label') ?? null;
    expect(nameOf('paint-new-proto')).toBe('新建素材');
    expect(nameOf('paint-assets')).toBe('选择素材');
    expect(nameOf('paint-layers')).toBe('图层管理器');
    expect(nameOf('paint-clip')).toBe('剪辑 · 排片子');
    expect(rail.querySelector('[data-testid="paint-to-edit"]')).toBeNull();
    expect(rail.querySelector('[data-testid="paint-new"]')).toBeNull();
    expect(rail.querySelector('[data-testid="paint-object"]')).toBeNull();
    unmount();
  });

  it('"剪辑 · 排片子"交回 onClip：同一 app 的另一页，竖条是出口', () => {
    const hits: string[] = [];
    mount(createElement(PaintRail, { open: true, view: 'assets', count: 0, onView: () => undefined, onToggle: () => undefined, onClip: () => hits.push('clip'), onNewProto: () => undefined }));
    act(() => {
      (document.querySelector('[data-testid="paint-clip"]') as HTMLButtonElement).click();
    });
    expect(hits).toEqual(['clip']);
    unmount();
  });

  it('"＋ 新建素材"在同一工程里加一份（新建工程归侧栏，不在竖条）', () => {
    const hits: string[] = [];
    mount(
      createElement(PaintRail, {
        open: true,
        view: 'assets',
        count: 0,
        onView: () => undefined,
        onToggle: () => undefined,
        onClip: () => undefined,
        onNewProto: () => hits.push('proto'),
      }),
    );
    act(() => {
      (document.querySelector('[data-testid="paint-new-proto"]') as HTMLButtonElement).click();
    });
    expect(hits).toEqual(['proto']);
    unmount();
  });

  it('去剪辑是按钮不是链接：不改整页导航语义，只交回调（落地址在 `nav.ts`）', () => {
    history.replaceState(null, '', '/host/paint/index.html?root=E%3A%2Fdemo&writer=http%3A%2F%2F127.0.0.1%3A5180');
    mount(createElement(PaintRail, { open: true, view: 'layers', count: 0, onView: () => undefined, onToggle: () => undefined, onClip: () => undefined, onNewProto: () => undefined }));
    expect(document.querySelector('[data-testid="paint-clip"]')).not.toBeNull();
    expect(document.querySelector('a[href*="/host/app/"]')).toBeNull();
    unmount();
  });

  it('台面不说剪辑的话：没有段、时间轴、播放', () => {
    mount(
      createElement(PaintStage, {
        found: null,
        width: 1280,
        height: 720,
        bone: null,
        part: null,
        skeleton: false,
        createTool: null,
        onPick: () => undefined,
        onAng: () => undefined,
        onPose: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onDraftPart: () => undefined,
      }),
    );
    const text = (document.querySelector('[data-testid="paint-stage"]') as HTMLElement).textContent ?? '';
    expect(text).toContain('没有 fig 素材');
    expect(text).not.toContain('时间轴');
    expect(text).not.toContain('播放');
    unmount();
  });

  it('对象态坞只说素材的事：不出现骨架三块', () => {
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: null,
        node: null,
        tree: [],
        bone: null,
        part: null,
        skeleton: false,
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    const text = (document.querySelector('[data-testid="paint-dock"]') as HTMLElement).textContent ?? '';
    expect(text).toContain('先选一份素材');
    expect(document.querySelector('[data-dock="rigtree"]')).toBeNull();
    expect(text).not.toContain('这一段');
    unmount();
  });

  it('编辑态坞只报点数与选中；不出现对象/骨架坞', () => {
    const proto = PrototypeSchema.parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        {
          id: 'body',
          bone: 'root',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] },
        },
      ],
    });
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/box/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        point: 0,
        skeleton: false,
        edit: true,
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    const dock = document.querySelector('[data-testid="paint-dock"]') as HTMLElement;
    expect(dock.getAttribute('data-mode')).toBe('edit');
    expect(dock.textContent).toContain('4 个点 · 1 个面，第 1 个点');
    // M0-09：抬头的"已选 n / 总数"与明细分开显示（draw 的点面板口径）
    expect(document.querySelector('[data-testid="edit-selected-count"]')?.textContent).toContain('已选 1 / 4 点');
    expect(dock.textContent).not.toContain('骨架树');
    expect(document.querySelector('[data-dock="shape"]')).toBeNull();
    unmount();
  });

  it('编辑子态互斥：线态只出线属性坞，点属性不在', () => {
    const proto = PrototypeSchema.parse({
      kind: 'box',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        {
          id: 'body',
          bone: 'root',
          box: { x: 0, y: 0, w: 20, h: 20 },
          paint: { type: 'shape', points: [[0, 0], [20, 0], [20, 20], [0, 20]], faces: [{ loop: [0, 1, 2, 3] }] },
        },
      ],
    });
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/box/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        skeleton: false,
        edit: true,
        editSub: 'edge',
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    expect(document.querySelector('[data-dock="edit-edge"]')).not.toBeNull();
    expect(document.querySelector('[data-dock="edit-point"]')).toBeNull();
    const text = (document.querySelector('[data-dock="edit-edge"]') as HTMLElement).textContent ?? '';
    expect(text).toContain('增加中点');
    expect(text).not.toContain('面内加点');
    unmount();
  });

  it('编辑事务：没改动时完成 / 取消置灰，改动后才可点', () => {
    const hits: string[] = [];
    const base = {
      skeleton: false,
      edit: true,
      current: 'card',
      part: 'body',
      selected: 1,
      editSub: 'point' as const,
      onSub: () => undefined,
      onSkeleton: () => undefined,
      onEdit: () => undefined,
      onFit: () => undefined,
      onDone: () => hits.push('done'),
      onCancel: () => hits.push('cancel'),
      onUndo: () => hits.push('undo'),
      undoBusy: false,
    };
    mount(createElement(PaintToolbar, { ...base, dirty: false }));
    const done = document.querySelector('[data-testid="paint-done"]') as HTMLButtonElement;
    const cancel = document.querySelector('[data-testid="paint-cancel"]') as HTMLButtonElement;
    expect(done.disabled).toBe(true);
    expect(cancel.disabled).toBe(true);
    unmount();

    mount(createElement(PaintToolbar, { ...base, dirty: true }));
    act(() => {
      (document.querySelector('[data-testid="paint-done"]') as HTMLButtonElement).click();
      (document.querySelector('[data-testid="paint-cancel"]') as HTMLButtonElement).click();
      (document.querySelector('[data-testid="paint-undo"]') as HTMLButtonElement).click();
    });
    expect(hits).toEqual(['done', 'cancel', 'undo']);
    unmount();
  });

  it('对象态选中部件：坞里能改宽，写回的是整盒（draw 的 shape 面板）', async () => {
    const proto = PrototypeSchema.parse({
      kind: 'card',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'body', name: '卡片身体', bone: 'root', box: { x: 0, y: 0, w: 320, h: 200 }, paint: { type: 'shape', fill: '#fff', radius: 12 } }],
    });
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        skeleton: false,
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: (_part: string, box: { x: number; y: number; w: number; h: number }) => boxes.push(box),
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    const width = document.querySelector('[data-testid="part-w"]') as HTMLInputElement;
    expect(width.value).toBe('320');
    // 别名只管显示：坞里念「卡片身体」，data-testid 仍按 id（引用键）
    expect(document.querySelector('[data-testid="dock-part-body"]')?.textContent).toContain('卡片身体');
    await act(async () => {
      // React 的 value tracker：直接赋值它认为"没变过"，要走原型上的 setter 才算一次输入
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setValue.call(width, '400');
      width.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // 提交发生在离焦：React 19 的 onBlur 挂在 focusout 上；也要等上一拍的 draft 刷完
    await act(async () => {
      width.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(boxes.at(-1)).toEqual({ x: 0, y: 0, w: 400, h: 200 });
    unmount();
  });

  it('实例属性：名称 / 填充 α / 点状态 / 删除入口都在（透明度不冒充素材属性）', () => {
    const proto = PrototypeSchema.parse({
      kind: 'card',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [
        {
          id: 'body',
          name: '卡片身体',
          box: { x: 0, y: 0, w: 100, h: 100 },
          paint: { type: 'shape', points: [[0, 0], [100, 0], [100, 100], [0, 100]], faces: [{ loop: [0, 1, 2, 3] }], fill: 'rgba(232,232,239,0.5)' },
        },
      ],
    });
    const deleted: string[] = [];
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        skeleton: false,
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
        onDeletePart: (id) => deleted.push(id),
      }),
    );
    expect((document.querySelector('[data-testid="part-name"]') as HTMLInputElement).value).toBe('卡片身体');
    expect((document.querySelector('[data-testid="part-fill-alpha"]') as HTMLInputElement).value).toBe('50');
    expect(document.querySelector('[data-testid="part-point-status"]')?.textContent).toContain('4 点 · 1 面 · 0 线');
    expect(document.querySelector('[data-testid="part-stroke-on"]')).not.toBeNull();
    act(() => {
      (document.querySelector('[data-testid="part-delete"]') as HTMLButtonElement).click();
    });
    expect(deleted).toEqual(['body']);
    // M3-07：坞里有「素材自带透明度」（draw `shape.alpha`），但它是素材属性、不是剪辑侧实例 alpha：
    // 面板文案必须说清"与剪辑里的实例透明度相乘"，且不给实例 alpha 的入口。
    const alpha = document.querySelector('[data-testid="part-alpha"]') as HTMLInputElement;
    expect(alpha.value).toBe('100');
    expect(alpha.title).toContain('素材');
    expect(document.body.textContent).not.toContain('实例透明度');
    unmount();
  });

  it('创建待定：只有创建坞的完成 / 取消，不露出实例属性', () => {
    const proto = PrototypeSchema.parse({
      kind: 'card',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'body', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    let done = 0;
    let cancel = 0;
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        skeleton: false,
        hasPending: true,
        pendingName: '矩形 1',
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
        onFinishCreate: () => { done += 1; },
        onCancelCreate: () => { cancel += 1; },
      }),
    );
    expect(document.querySelector('[data-testid="part-box"]')).toBeNull();
    expect(document.body.textContent).toContain('已生成「矩形 1」');
    act(() => { (document.querySelector('[data-testid="paint-create-done"]') as HTMLButtonElement).click(); });
    act(() => { (document.querySelector('[data-testid="paint-create-cancel"]') as HTMLButtonElement).click(); });
    expect({ done, cancel }).toEqual({ done: 1, cancel: 1 });
    unmount();
  });

  it('多边形创建坞有「点吸附」，默认开、可关；线没有这项', () => {
    const proto = PrototypeSchema.parse({
      kind: 'card',
      engine: 'fig',
      layers: [{ id: 'layer1', name: '图层 1' }],
      bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
      parts: [{ id: 'body', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape', fill: '#fff' } }],
    });
    const opts: { snap?: boolean }[] = [];
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: null,
        skeleton: false,
        createTool: 'poly',
        createOpts: { snap: true },
        onCreateOpt: (next) => opts.push(next),
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    const snap = document.querySelector('[data-testid="paint-opt-snap"]') as HTMLInputElement;
    expect(snap).not.toBeNull();
    expect(snap.checked).toBe(true);
    act(() => { snap.click(); });
    expect(opts).toEqual([{ snap: false }]);
    unmount();
  });

  it('空骨架的骨架结构坞能点「添加根骨」，走 root 编辑', () => {
    const proto = PrototypeSchema.parse({ kind: 'card', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }], bones: [], parts: [] });
    const calls: [string, unknown][] = [];
    let entered = 0;
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: null,
        skeleton: true,
        skeletonTab: 'pose',
        onEnterBone: () => { entered += 1; },
        onPick: () => undefined,
        onBone: (path, change) => calls.push([path, change]),
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    expect(document.querySelector('[data-testid="paint-add-root"]')).toBeNull();
    const enter = document.querySelector('[data-testid="paint-enter-bone"]') as HTMLButtonElement | null;
    expect(enter).not.toBeNull();
    act(() => { enter?.click(); });
    expect(entered).toBe(1);
    unmount();

    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: null,
        skeleton: false,
        edit: true,
        editSub: 'bone',
        onPick: () => undefined,
        onBone: (path, change) => calls.push([path, change]),
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    const root = document.querySelector('[data-testid="paint-add-root"]') as HTMLButtonElement | null;
    expect(root).not.toBeNull();
    act(() => { root?.click(); });
    expect(calls).toEqual([['prototypes/card/proto.json', { k: 'root' }]]);
    unmount();
  });

  it('姿态坞的 IK 链：显示链、可设 / 清 / 开关，缺链时置灰', () => {
    const proto = PrototypeSchema.parse({ kind: 'card', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }], bones: [], parts: [] });
    const tree = [
      { id: 'a', parent: null, depth: 0, len: 60, ang: 90, name: null },
      { id: 'b', parent: 'a', depth: 1, len: 60, ang: 0, name: null },
    ];
    let set = 0;
    let clear = 0;
    let toggle = 0;
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: tree[1]!,
        tree,
        bone: 'b',
        part: null,
        skeleton: true,
        skeletonTab: 'pose',
        ik: ['a', 'b'],
        ikOn: true,
        onSetIk: () => { set += 1; },
        onClearIk: () => { clear += 1; },
        onToggleIk: () => { toggle += 1; },
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    expect(document.querySelector('[data-testid="paint-ik-chain"]')?.textContent).toContain('a → b');
    act(() => { (document.querySelector('[data-testid="paint-ik-set"]') as HTMLButtonElement).click(); });
    act(() => { (document.querySelector('[data-testid="paint-ik-toggle"]') as HTMLButtonElement).click(); });
    act(() => { (document.querySelector('[data-testid="paint-ik-clear"]') as HTMLButtonElement).click(); });
    expect({ set, toggle, clear }).toEqual({ set: 1, toggle: 1, clear: 1 });
    unmount();
  });

  it('骨架姿态只给缓冲 / 前置轮廓开关，半径与应用留在归点坞', () => {
    const proto = PrototypeSchema.parse({ kind: 'card', engine: 'fig', layers: [{ id: 'layer1', name: '图层 1' }], bones: [], parts: [] });
    const tree = [
      { id: 'a', parent: null, depth: 0, len: 60, ang: 90, name: null },
      { id: 'b', parent: 'a', depth: 1, len: 60, ang: 0, name: null },
    ];
    const seen: boolean[] = [];
    mount(
      createElement(PaintDocks, { policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: tree[0]!,
        tree,
        bone: 'a',
        part: null,
        skeleton: true,
        skeletonTab: 'pose',
        weightMarks: {
          showBuffer: true,
          showPreOutline: true,
          onShowBuffer: (next) => { seen.push(next); },
          onShowPreOutline: () => undefined,
        },
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    const buffer = document.querySelector('[data-testid="paint-pose-buffer"]') as HTMLInputElement;
    const outline = document.querySelector('[data-testid="paint-pose-preoutline"]') as HTMLInputElement;
    expect([buffer.checked, outline.checked]).toEqual([true, true]);
    expect(document.querySelector('[data-testid="paint-pose-wtr"]')).toBeNull();
    expect(document.querySelector('[data-testid="paint-pose-apply"]')).toBeNull();
    act(() => { buffer.click(); });
    expect(seen).toEqual([false]);
    unmount();
  });
});

