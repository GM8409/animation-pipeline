// M3-08 方向键微移的纯函数：步长夹取 / 屏幕 px 折算 / 对象态整组平移 / 编辑态只挪选中点。
//
// draw 依据：`edit.js` 的 `nudge`（`dxPx / state.scale`、编辑态 `rotVec(-sh.rot)`、对象态
// `instMove` 且锁层直接 return）与 `keys.js` 的 `onArrow`（±1 × `#stepPx`）。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema } from '../../contract/schema/prototype.ts';
import type { FigProto } from '../../contract/fig-types.ts';
import { editPartOf } from '../../runtime/interpreters/fig-part.ts';
import { nudgeBoxesOf, nudgeDeltaOf, nudgePointsOf, nudgeStepOf } from '../../host/paint/ops/paint-nudge.ts';

function protoOf(extra: Record<string, unknown> = {}): FigProto {
  return PrototypeSchema.parse({
    kind: 'card',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1', ...(extra['layer'] as object | undefined) }],
    bones: [{ id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 }],
    parts: [
      {
        id: 'board',
        box: { x: 0, y: 0, w: 100, h: 50 },
        paint: { type: 'shape', points: [[0, 0], [100, 0], [100, 50], [0, 50]], faces: [{ loop: [0, 1, 2, 3] }], fill: '#7aa2ff' },
      },
      {
        id: 'turned',
        box: { x: 200, y: 0, w: 40, h: 40 },
        rot: 90,
        paint: { type: 'shape', points: [[200, 0], [240, 0], [240, 40], [200, 40]], faces: [{ loop: [0, 1, 2, 3] }], fill: '#fff' },
      },
    ],
    ...(extra['proto'] as object | undefined),
  }) as FigProto;
}

describe('nudge 步长与折算', () => {
  it('步长夹在 0.1–40，非法值回 1（draw #stepPx 的 min / max）', () => {
    expect(nudgeStepOf(0)).toBe(0.1);
    expect(nudgeStepOf(-5)).toBe(0.1);
    expect(nudgeStepOf(0.3)).toBe(0.3);
    expect(nudgeStepOf(80)).toBe(40);
    expect(nudgeStepOf(Number.NaN)).toBe(1);
  });

  it('屏幕像素除以视图缩放；缩放为 0 时按 1 挡住除零', () => {
    expect(nudgeDeltaOf(10, -5, 2)).toEqual([5, -2.5]);
    expect(nudgeDeltaOf(3, 3, 0)).toEqual([3, 3]);
  });
});

describe('对象态：整组平移', () => {
  it('选中一块：一个 boxAll，盒平移、点数不变', () => {
    const proto = protoOf();
    const edit = nudgeBoxesOf(proto, ['board'], undefined, 3, -2);
    expect(edit?.k).toBe('boxAll');
    const out = editPartOf(proto, edit!);
    const board = out.parts.find((part) => part.id === 'board')!;
    expect(board.box).toEqual({ x: 3, y: -2, w: 100, h: 50 });
    expect(board.paint.type === 'shape' && board.paint.points?.length).toBe(4);
    expect(out.parts.find((part) => part.id === 'turned')?.box).toEqual({ x: 200, y: 0, w: 40, h: 40 });
  });

  it('多选：仍是一条编辑（一步撤销），两块都动', () => {
    const proto = protoOf();
    const edit = nudgeBoxesOf(proto, ['board', 'turned'], undefined, 1, 1);
    expect(edit?.k === 'boxAll' && edit.edits.length).toBe(2);
    const out = editPartOf(proto, edit!);
    expect(out.parts.map((part) => [part.id, part.box.x, part.box.y])).toEqual([
      ['board', 1, 1],
      ['turned', 201, 1],
    ]);
  });

  it('锁住的层不动；全锁 → null（draw 锁层直接 return）', () => {
    const proto = protoOf({ layer: { locked: true } });
    expect(nudgeBoxesOf(proto, ['board'], undefined, 5, 0)).toBeNull();
  });

  it('没选 / 选中不存在的 id → null', () => {
    const proto = protoOf();
    expect(nudgeBoxesOf(proto, [], undefined, 1, 1)).toBeNull();
    expect(nudgeBoxesOf(proto, ['ghost'], undefined, 1, 1)).toBeNull();
  });
});

describe('编辑态：只挪选中的点', () => {
  it('未自转：世界方向直接加到选中的点上，其余点不动', () => {
    const proto = protoOf();
    const edit = nudgePointsOf(proto, 'board', [0, 2], 4, 6);
    expect(edit?.k).toBe('points');
    const out = editPartOf(proto, edit!);
    const paint = out.parts.find((part) => part.id === 'board')!.paint;
    expect(paint.type === 'shape' && paint.points).toEqual([[4, 6], [100, 0], [104, 56], [0, 50]]);
  });

  it('转过 90° 的块：世界方向先逆旋转回原始点空间，再加到选中点上', () => {
    const proto = protoOf();
    const edit = nudgePointsOf(proto, 'turned', [0], 10, 0);
    expect(edit?.k).toBe('points');
    const out = editPartOf(proto, edit!);
    const paint = out.parts.find((part) => part.id === 'turned')!.paint;
    // 世界 +x 方向对 rot 90° 的块 = 原始空间 -y 方向（toLocalDir(10,0,90) = [0,-10]），其余点不动
    expect(paint.type === 'shape' && paint.points).toEqual([[200, -10], [240, 0], [240, 40], [200, 40]]);
    // 自转与支点原样保留，不烘焙、不归零
    const turned = out.parts.find((part) => part.id === 'turned')!;
    expect(turned.rot).toBe(90);
  });

  it('没选点 / 不是几何块 → null', () => {
    const proto = protoOf();
    expect(nudgePointsOf(proto, 'board', [], 1, 1)).toBeNull();
    expect(nudgePointsOf(proto, null, [0], 1, 1)).toBeNull();
    expect(nudgePointsOf(proto, 'ghost', [0], 1, 1)).toBeNull();
  });
});
