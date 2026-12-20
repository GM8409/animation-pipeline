// 工具条互斥入口与关坞联动：纯逻辑测试，不渲染 React。
import { describe, expect, it } from 'vitest';
import {
  offToolsOnClose,
  paintToolCallbacksOf,
} from '../../host/paint/docks/paint-toolbar-model.ts';
import type { PaintToolSource } from '../../host/paint/docks/paint-toolbar-model.ts';
import type { EraseMode } from '../../host/paint/ops/paint-brush-metrics.ts';
import type { PaintDockId } from '../../host/paint/docks/dock-layout.ts';

function toolSource(overrides: Partial<PaintToolSource> = {}) {
  const log: string[] = [];
  const src: PaintToolSource = {
    brush: {
      exit: () => { log.push('brush.exit'); },
      dock: { toggle: () => { log.push('brush.toggle'); } },
    },
    createOpen: false,
    createTool: null,
    toggleCreate: () => { log.push('create.toggle'); },
    exitCreate: () => { log.push('create.exit'); },
    fieldOn: false,
    setFieldOn: (on) => { log.push(`field:${on}`); },
    edit: false,
    editSub: 'point',
    bindPick: false,
    toggleBind: () => { log.push('bind.toggle'); },
    setMode: (mode) => { log.push(`mode:${mode}`); },
    ...overrides,
  };
  return { src, log };
}

function closeSource(eraser: EraseMode = 'off', brushOn = false, weightOn = false) {
  const log: string[] = [];
  return {
    log,
    src: {
      setFieldOn: (on: boolean) => { log.push(`field:${on}`); },
      exitCreate: () => { log.push('create.exit'); },
      brush: {
        dock: {
          on: brushOn,
          eraser,
          toggle: () => { log.push('brush.toggle'); },
          setEraser: (next: EraseMode) => { log.push(`brush.eraser:${next}`); },
        },
      },
      weight: {
        active: weightOn,
        toggle: () => { log.push('weight.toggle'); },
      },
    },
  };
}

describe('绘画台工具条互斥入口', () => {
  it('创建、骨架、编辑、绑定都先退手绘，再切自己的开关 / 模式', () => {
    const { src, log } = toolSource();
    const cb = paintToolCallbacksOf(src);

    cb.onCreate();
    cb.onSkeleton(true);
    cb.onSkeleton(false);
    cb.onEdit(true);
    cb.onEdit(false);
    cb.onBind();

    expect(log).toEqual([
      'brush.exit', 'create.toggle',
      'brush.exit', 'mode:skeleton',
      'brush.exit', 'mode:object',
      'brush.exit', 'mode:edit',
      'brush.exit', 'mode:object',
      'brush.exit', 'bind.toggle',
    ]);
  });

  it('选择会一次收起对象态里开着的创建、引力场与绑定拾取；没开的不乱动', () => {
    const active = toolSource({ createOpen: true, fieldOn: true, bindPick: true });
    paintToolCallbacksOf(active.src).onSelect();
    expect(active.log).toEqual(['brush.exit', 'create.exit', 'field:false', 'bind.toggle']);

    const toolOnly = toolSource({ createTool: 'rect' });
    paintToolCallbacksOf(toolOnly.src).onSelect();
    expect(toolOnly.log).toEqual(['brush.exit', 'create.exit']);

    const idle = toolSource();
    paintToolCallbacksOf(idle.src).onSelect();
    expect(idle.log).toEqual(['brush.exit']);
  });

  it('引力场只在编辑态点 / 线 / 面允许切换，编辑骨架和对象态直接忽略', () => {
    const point = toolSource({ edit: true, editSub: 'point' });
    paintToolCallbacksOf(point.src).onField();
    expect(point.log).toEqual(['brush.exit', 'field:true']);

    const on = toolSource({ edit: true, editSub: 'face', fieldOn: true });
    paintToolCallbacksOf(on.src).onField();
    expect(on.log).toEqual(['brush.exit', 'field:false']);

    const bone = toolSource({ edit: true, editSub: 'bone' });
    paintToolCallbacksOf(bone.src).onField();
    expect(bone.log).toEqual([]);

    const object = toolSource();
    paintToolCallbacksOf(object.src).onField();
    expect(object.log).toEqual([]);
  });

  it('手绘按钮直接切画笔坞，不先走 brush.exit', () => {
    const { src, log } = toolSource();
    paintToolCallbacksOf(src).onBrush();
    expect(log).toEqual(['brush.toggle']);
  });
});

describe('关坞联动退工具', () => {
  it('关引力场 / 创建坞分别收对应工具', () => {
    const field = closeSource();
    offToolsOnClose(field.src, 'field');
    expect(field.log).toEqual(['field:false']);

    const create = closeSource();
    offToolsOnClose(create.src, 'create');
    expect(create.log).toEqual(['create.exit']);
  });

  it('关手绘坞：橡皮开着先复位橡皮，否则笔开着才收笔', () => {
    const erasing = closeSource('fine', false);
    offToolsOnClose(erasing.src, 'brush');
    expect(erasing.log).toEqual(['brush.eraser:off']);

    const drawing = closeSource('off', true);
    offToolsOnClose(drawing.src, 'brush');
    expect(drawing.log).toEqual(['brush.toggle']);

    const idle = closeSource('off', false);
    offToolsOnClose(idle.src, 'brush');
    expect(idle.log).toEqual([]);
  });

  it('关归点 / 骨架结构坞时只在归点激活时退出', () => {
    const active = closeSource('off', false, true);
    offToolsOnClose(active.src, 'weight');
    offToolsOnClose(active.src, 'rig');
    expect(active.log).toEqual(['weight.toggle', 'weight.toggle']);

    const idle = closeSource('off', false, false);
    offToolsOnClose(idle.src, 'weight');
    expect(idle.log).toEqual([]);

    const other = closeSource('off', false, true);
    const id: PaintDockId = 'layer';
    offToolsOnClose(other.src, id);
    expect(other.log).toEqual([]);
  });
});