// 对象态拾取顺序：实例优先，实例没挡住才轮到骨（draw `contextMenu.js:71-81`）。
//
// 这里只测“指针是否压在部件上”这一层判断；真正的分支在 `canvasPointerDown`，
// 它先用这个函数决定走对象路由还是骨路由，所以只要这一层对，顺序就对。
import { describe, expect, it } from 'vitest';
import type { CanvasProto } from '../../host/paint/canvas/paint-canvas-geom';
import { partUnderPointer } from '../../host/paint/canvas/paint-canvas-down';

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
const cam = { scale: 1 } as never;

describe('对象态拾取 · 实例优先', () => {
  it('压在部件盒里算命中（同位置的骨抢不走）', () => {
    expect(partUnderPointer({ proto: protoOf(), part: null, multi: false, boxes, cam }, { x: 50, y: 50 })).toBe(true);
  });

  it('空白处不算命中，让骨与框选接手', () => {
    expect(partUnderPointer({ proto: protoOf(), part: null, multi: false, boxes, cam }, { x: 300, y: 300 })).toBe(false);
  });

  it('锁定层 / 隐藏件不参与命中', () => {
    expect(partUnderPointer({ proto: protoOf(true), part: null, multi: false, boxes, cam }, { x: 50, y: 50 })).toBe(false);
    expect(partUnderPointer({ proto: protoOf(false, false), part: null, multi: false, boxes, cam }, { x: 50, y: 50 })).toBe(false);
  });

  it('已选部件的角柄露在盒外也算命中，拖角不会被骨抢走', () => {
    // 盒 (0,0,100,100) 的右下角在 (100,100)；指针在角外 6px 处。
    expect(partUnderPointer({ proto: protoOf(), part: 'a', multi: false, boxes, cam }, { x: 106, y: 106 })).toBe(true);
    // 同样的位置，没选这块时就不算（柄没画出来）。
    expect(partUnderPointer({ proto: protoOf(), part: null, multi: false, boxes, cam }, { x: 106, y: 106 })).toBe(false);
  });

  it('多选时不看单块柄，只看盒', () => {
    expect(partUnderPointer({ proto: protoOf(), part: 'a', multi: true, boxes, cam }, { x: 106, y: 106 })).toBe(false);
  });
});
