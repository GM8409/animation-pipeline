// @vitest-environment happy-dom
// M0-03 · 绑定入口接线：三条入口都走同一份 `partBindsOf`
//
// 1. 实例属性里的「绑定」行：告诉这块实例挂在哪根骨上，能一键解除；
// 2. 骨架结构坞（RigDock → BonePanel → PartBinds）：逐行绑到 / 解绑；
// 3. 姿态坞的「已绑定部件」：只看这根骨挂了谁。
//
// 以前 PartBinds 有实现但没有任何调用方传 `parts` / `onBindPart`，UI 从来没显示过。
import { describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { PaintDocks } from '../../host/paint/PaintChrome.tsx';
import { SkeletonPoseDock } from '../../host/paint/docks/SkeletonDocks.tsx';
import { PrototypeSchema } from '../../contract/schema/index';
import { paintPolicy } from '../../host/paint/ops/paint-policy.ts';

const dockPolicy = paintPolicy({
  mode: 'object', editSub: 'point', skeletonTab: 'pose', tool: 'select',
  hasProject: true, hasSkeleton: true, boneCount: 1,
  selection: { shapes: 1, bones: 0 },
  partLocked: false, layerLocked: false, selectedBoneBound: true,
  layerCount: 1, hasActiveLayer: true,
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const protoOf = (parts: readonly Record<string, unknown>[]) =>
  PrototypeSchema.parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts,
  });

const decode = (value: string) => decodeURIComponent(value);

describe('绑定入口', () => {
  it('实例属性有「绑定」行：显示挂的骨，点「解除」把这块交出去', () => {
    const proto = protoOf([
      { id: 'body', bone: 'root', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape', fill: '#fff' } },
    ]);
    const unbound: string[] = [];
    mount(
      createElement(PaintDocks, {
        policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        skeleton: false,
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onUnbind: (id) => unbound.push(id),
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    expect(decode(document.querySelector('[data-testid="part-bind-status"]')?.textContent ?? '')).toBe('root');
    act(() => {
      (document.querySelector('[data-testid="part-unbind"]') as HTMLButtonElement).click();
    });
    expect(unbound).toEqual(['body']);
    unmount();
  });

  it('没绑骨的实例：写明"未绑骨"，不给解除按钮', () => {
    const proto = protoOf([{ id: 'body', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape', fill: '#fff' } }]);
    mount(
      createElement(PaintDocks, {
        policy: dockPolicy,
        found: { proto, path: 'prototypes/card/proto.json' },
        node: null,
        tree: [],
        bone: null,
        part: 'body',
        skeleton: false,
        onPick: () => undefined,
        onBone: () => undefined,
        onBindPart: () => undefined,
        onUnbind: () => undefined,
        onPickPart: () => undefined,
        onBox: () => undefined,
        onRadius: () => undefined,
        onStyle: () => undefined,
      }),
    );
    expect(document.querySelector('[data-testid="part-bind-status"]')?.textContent).toContain('未绑骨');
    expect(document.querySelector('[data-testid="part-unbind"]')).toBeNull();
    unmount();
  });

  it('姿态坞「已绑定部件」只列当前骨挂的，别的部件不混进来', () => {
    const binds: [string, string, string | null][] = [];
    mount(
      createElement(SkeletonPoseDock, {
        tree: [{ id: 'root', name: null, parent: null, depth: 0, len: 40, ang: 0 }],
        node: { id: 'root', name: null, parent: null, depth: 0, len: 40, ang: 0 },
        pose: {},
        ik: null,
        ikOn: false,
        showBuffer: false,
        showPreOutline: false,
        onShowBuffer: () => undefined,
        onShowPreOutline: () => undefined,
        onReset: () => undefined,
        onSetIk: () => undefined,
        onClearIk: () => undefined,
        onToggleIk: () => undefined,
        onEnterBone: () => undefined,
        bone: 'root',
        path: 'prototypes/card/proto.json',
        parts: [
          { id: 'body', bone: 'root' },
          { id: 'arm', bone: null },
        ],
        onBindPart: (path, part, bone) => binds.push([path, part, bone]),
      }),
    );
    const dock = document.querySelector('[data-testid="paint-pose-binds"]') as HTMLElement;
    expect(dock.textContent).toContain('body');
    expect(dock.textContent).not.toContain('arm');
    act(() => {
      (document.querySelector('[data-testid="unbind-part-body"]') as HTMLButtonElement).click();
    });
    expect(binds).toEqual([['prototypes/card/proto.json', 'body', null]]);
    unmount();
  });

  it('姿态坞没选骨时只提示，不列按钮', () => {
    mount(
      createElement(SkeletonPoseDock, {
        tree: [{ id: 'root', name: null, parent: null, depth: 0, len: 40, ang: 0 }],
        node: null,
        pose: {},
        ik: null,
        ikOn: false,
        showBuffer: false,
        showPreOutline: false,
        onShowBuffer: () => undefined,
        onShowPreOutline: () => undefined,
        onReset: () => undefined,
        onSetIk: () => undefined,
        onClearIk: () => undefined,
        onToggleIk: () => undefined,
        onEnterBone: () => undefined,
        parts: [{ id: 'body', bone: 'root' }],
        onBindPart: () => undefined,
      }),
    );
    expect(document.querySelector('[data-testid="paint-pose-binds"]')?.textContent).toContain('先在骨架树里选一根骨');
    expect(document.querySelector('[data-testid="unbind-part-body"]')).toBeNull();
    unmount();
  });
});
