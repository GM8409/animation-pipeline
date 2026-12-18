// 对象态拾取顺序：选中部件的角边柄优先（防止拖柄被骨抢走）→ 骨优先于实例 → 对象路由。
// 和 draw `objectDrag.js::objectDown` 同口径：骨线画在实例之上，叠在一起先选骨。
import { describe, expect, it, vi } from 'vitest';
import type { CanvasProto } from '../../host/paint/canvas/paint-canvas-geom';
import { canvasPointerDown, partHandleUnderPointer, partUnderPointer } from '../../host/paint/canvas/paint-canvas-down';
import type { CanvasDownOptions } from '../../host/paint/canvas/paint-canvas-down';

function protoOf(locked = false, visible = true): CanvasProto {
  return {
    kind: 'pick',
    engine: 'fig',
    unit: 1,
    bones: [],
    parts: [
      { id: 'a', layer: 'l1', box: { x: 0, y: 0, w: 100, h: 100 }, paint: { type: 'shape' }, visible },
    ],
    layers: [{ id: 'l1', name: '图层 1', locked }],
  } as unknown as CanvasProto;
}

const boxes = [{ id: 'a', box: { x: 0, y: 0, w: 100, h: 100 } }];
const cam = { scale: 1, ox: 0, oy: 0 } as never;

function optionsOf(overrides: Partial<CanvasDownOptions> = {}): CanvasDownOptions {
  const noop = () => undefined;
  return {
    event: { button: 0, shiftKey: false, altKey: false, clientX: 0, clientY: 0 } as never,
    point: { x: 50, y: 50 },
    cam,
    proto: protoOf(),
    part: null,
    parts: [],
    multi: false,
    space: false,
    showBones: true,
    boneEdit: false,
    poseMode: false,
    bindPick: false,
    edit: false,
    editSub: 'point',
    addMode: null,
    weight: null,
    weightAtRef: { current: null },
    weightDragRef: { current: false },
    sticks: [{ id: 'b1', x1: 0, y1: 50, x2: 100, y2: 50 }],
    boxes,
    panRef: { current: null },
    dragRef: { current: null },
    poseDragRef: { current: null },
    pointDragRef: { current: null },
    resizeRef: { current: null },
    moveRef: { current: null },
    rotateRef: { current: null },
    scaleRef: { current: null },
    marqueeRef: { current: null },
    ikRef: { current: null },
    ikOnRef: { current: false },
    poseRef: { current: {} },
    createDown: () => false,
    capture: noop,
    onPick: noop,
    rigObb: null,
    selBones: [],
    onStartRig: noop,
    onPickPart: noop,
    facePick: null,
    ...overrides,
  } as CanvasDownOptions;
}

describe('对象态拾取 · 骨优先于实例', () => {
  it('实例盒命中仍成立（但骨命中会先消费）', () => {
    expect(partUnderPointer({ proto: protoOf(), boxes }, { x: 50, y: 50 })).toBe(true);
    expect(partUnderPointer({ proto: protoOf(), boxes }, { x: 300, y: 300 })).toBe(false);
  });

  it('锁定层 / 隐藏件不参与实例命中', () => {
    expect(partUnderPointer({ proto: protoOf(true), boxes }, { x: 50, y: 50 })).toBe(false);
    expect(partUnderPointer({ proto: protoOf(false, false), boxes }, { x: 50, y: 50 })).toBe(false);
  });

  it('已选部件的角边柄露在盒外也算命中，拖角不会被骨抢走', () => {
    // 盒 (0,0,100,100) 的右下角在 (100,100)；指针在角外 6px 处。
    expect(partHandleUnderPointer({ proto: protoOf(), part: 'a', multi: false, cam }, { x: 106, y: 106 })).toBe(true);
    expect(partHandleUnderPointer({ proto: protoOf(), part: null, multi: false, cam }, { x: 106, y: 106 })).toBe(false);
    expect(partHandleUnderPointer({ proto: protoOf(), part: 'a', multi: true, cam }, { x: 106, y: 106 })).toBe(false);
  });

  it('骨和实例叠在一起：按下先选骨（onPick + 起手骨移动），不切实例', () => {
    const onPick = vi.fn();
    const onPickPart = vi.fn();
    const onStartRig = vi.fn();
    canvasPointerDown(optionsOf({ onPick, onPickPart, onStartRig }));
    expect(onPick).toHaveBeenCalledWith('b1', false);
    expect(onPickPart).not.toHaveBeenCalled();
    expect(onStartRig).toHaveBeenCalledWith('move', { x: 50, y: 50 }, null, -1, ['b1']);
  });

  it('骨没中时才落到实例（照常起手拖动）', () => {
    const onPick = vi.fn();
    const onPickPart = vi.fn();
    const options = optionsOf({ point: { x: 50, y: 90 }, onPick, onPickPart });
    canvasPointerDown(options);
    expect(onPick).not.toHaveBeenCalled();
    expect(onPickPart).toHaveBeenCalledWith('a');
    expect(options.moveRef.current?.ids).toEqual(['a']);
  });

  it('已选部件的角柄压在骨上时柄优先（照常起手改盒，不选骨）', () => {
    const onPick = vi.fn();
    const onPickPart = vi.fn();
    const options = optionsOf({
      point: { x: 0, y: 0 },
      part: 'a',
      parts: ['a'],
      sticks: [{ id: 'b1', x1: 0, y1: 0, x2: 100, y2: 0 }],
      onPick,
      onPickPart,
    });
    canvasPointerDown(options);
    expect(onPick).not.toHaveBeenCalled();
    expect(onPickPart).not.toHaveBeenCalled();
    expect(options.resizeRef.current?.part).toBe('a');
  });
});
