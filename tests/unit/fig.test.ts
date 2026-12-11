// B1a · fig 解释器：盒子、绘制指令、派生能力、加载期拒绝
//
// 用例分两类，别混：
//   1. 几何：盒子在多少像素上——手算过一遍才写进来，断言的是数；
//   2. 指令：画到哪、画多大——用一个记录器收 `Raster` 调用，不启 canvas。
// "同 t 同 hash" 属于 c 段的整帧验收，这里只保证单帧可复现。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Raster } from '../../contract/types';
import { world } from '../../contract/types';
import type { FigProto } from '../../contract/schema/fig';
import { PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import { createFig, drawFig, measureFig } from '../../runtime/interpreters/fig';

const readProto = (relative: string): FigProto => {
  const raw = JSON.parse(
    readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8'),
  ) as unknown;
  const result = validate(PrototypeSchema, raw, relative);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  if (result.data.engine !== 'fig') throw new Error('夹具不是 fig');
  return result.data;
};

const card = (): FigProto => readProto('prototypes/card/proto.json');
const text = (): FigProto => readProto('prototypes/text/proto.json');

/** 两骨样例：child 在 root 的 (100,0)，部件挂在 child 上。 */
const armProto = (): FigProto => ({
  kind: 'arm',
  engine: 'fig',
  bones: [
    { id: 'root', parent: null, at: [0, 0], angle: 0, len: 0 },
    { id: 'arm', parent: 'root', at: [100, 0], angle: 0, len: 50 },
  ],
  parts: [{ id: 'hand', bone: 'arm', box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape' } }],
});

function recorder(): { raster: Raster; ops: string[] } {
  const ops: string[] = [];
  const raster: Raster = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: (dx, dy) => ops.push(`translate ${dx},${dy}`),
    rotate: (radians) => ops.push(`rotate ${radians.toFixed(4)}`),
    scale: (factor) => ops.push(`scale ${factor}`),
    alpha: (value) => ops.push(`alpha ${value}`),
    rect: (x, y, w, h, color, radius) =>
      ops.push(`rect ${x},${y},${w},${h} ${color}${radius === undefined ? '' : ` r${radius}`}`),
    path: (d) => ops.push(`path ${d}`),
    text: (t, x, y, o) => ops.push(`text ${t} ${x},${y} ${o.align} ${o.font} ${o.color}`),
  };
  return { raster, ops };
}

describe('几何 · measure 是骨链变换后的包围盒', () => {
  it('静止：card 就是它自己的盒子', () => {
    expect(measureFig(card(), undefined)).toEqual({ x: 0, y: 0, w: 320, h: 200 });
  });

  it('根骨转 90°：宽高互换，且向左长出去', () => {
    // (0,0)(320,0)(320,200)(0,200) 顺时针 90° → (0,0)(0,320)(-200,320)(-200,0)
    expect(measureFig(card(), { root: 90 })).toEqual({ x: -200, y: 0, w: 200, h: 320 });
  });

  it('子骨转 90°：部件绕父骨末端转，不在原点', () => {
    expect(measureFig(armProto(), { arm: 90 })).toEqual({ x: 90, y: 0, w: 20, h: 20 });
  });

  it('unit 是骨与部件的公共尺度', () => {
    const proto: FigProto = {
      kind: 'unit',
      engine: 'fig',
      unit: 48,
      bones: [{ id: 'root', parent: null, at: [1, 0], angle: 0, len: 0 }],
      parts: [{ id: 'p', bone: 'root', box: { x: 0, y: 0, w: 1, h: 1 }, paint: { type: 'shape' } }],
    };
    expect(measureFig(proto, undefined)).toEqual({ x: 48, y: 0, w: 48, h: 48 });
  });

  it('同一个姿态量两次，结果全等（纯函数）', () => {
    const proto = armProto();
    expect(measureFig(proto, { arm: 37 })).toEqual(measureFig(proto, { arm: 37 }));
  });
});

describe('绘制 · 位置只认 at，盒子是派生快照', () => {
  const view = (
    at: { x: number; y: number },
    structure: Record<string, number> = {},
    box = { x: at.x, y: at.y, w: 0, h: 0 },
  ) => ({
    id: 'A:body',
    proto: 'card',
    at: world(at.x, at.y),
    structure,
    box,
    alpha: 1,
    focus: 1,
    z: 0,
    spec: {},
  });

  it('card 平移到 at 后画一个 320×200 的圆角矩形', () => {
    const { raster, ops } = recorder();
    createFig(card()).draw(raster, view({ x: 10, y: 20 }));
    expect(ops).toEqual([
      'save',
      'translate 10,20',
      'save',
      'translate 0,0',
      'rotate 0.0000',
      'scale 1',
      'rect 0,0,320,200 #e8e8ef r12',
      'restore',
      'restore',
    ]);
  });

  it('text 画法：center 对齐时锚点在盒子中线，垂直居中', () => {
    const { raster, ops } = recorder();
    createFig(text()).draw(raster, view({ x: 0, y: 0 }));
    expect(ops.at(-3)).toBe('text 示例文字 240,32 center 48px sans-serif #e8e8ef');
  });

  it('姿态变了，原点不动：只影响旋转，不影响 translate', () => {
    const { raster, ops } = recorder();
    const material = createFig(card());
    material.draw(raster, view({ x: 0, y: 0 }, { root: 90 }));
    expect(ops[1]).toBe('translate 0,0');
    expect(ops).toContain('rotate 1.5708');
  });

  it('box 只是快照：给一个错位的 box，画出来的位置不变', () => {
    const { raster, ops } = recorder();
    createFig(card()).draw(raster, view({ x: 7, y: 9 }, {}, { x: -999, y: -999, w: 1, h: 1 }));
    expect(ops[1]).toBe('translate 7,9');
  });

  it('位置变了，姿态不变：structure 原样，translate 跟走', () => {
    const { raster, ops } = recorder();
    const material = createFig(card());
    material.draw(raster, view({ x: 100, y: 50 }, { root: 30 }));
    material.draw(raster, view({ x: 200, y: 80 }, { root: 30 }));
    expect(ops.filter((op) => op.startsWith('translate ') && !op.includes('0,0'))).toEqual([
      'translate 100,50',
      'translate 200,80',
    ]);
    expect(ops.filter((op) => op.startsWith('rotate '))).toEqual(['rotate 0.5236', 'rotate 0.5236']);
  });

  it('绘制不改原型：两次画完，proto 与初值 deep equal', () => {
    const proto = card();
    const before = structuredClone(proto);
    const { raster } = recorder();
    const material = createFig(proto);
    material.draw(raster, view({ x: 0, y: 0 }));
    material.draw(raster, view({ x: 5, y: 5 }, { root: 12 }));
    expect(proto).toEqual(before);
  });
});

describe('能力表 · 由骨头派生', () => {
  it('一根骨一条 pose，writes 是 structure', () => {
    const actions = createFig(armProto()).actions;
    expect(actions.map((a) => a.name)).toEqual(['pose:root', 'pose:arm']);
    expect(actions.every((a) => a.writes.join() === 'structure')).toBe(true);
  });

  it('pose 的参数只收一个 deg，多余键被拒', () => {
    const params = createFig(armProto()).actions[1]?.params;
    if (params === undefined) throw new Error('没有 pose:arm');
    expect(params.safeParse({ deg: 12 }).success).toBe(true);
    expect(params.safeParse({ deg: 12, ease: 'x' }).success).toBe(false);
    expect(params.safeParse({ deg: '12' }).success).toBe(false);
  });
});

describe('加载期 · 画不出来的东西不许进', () => {
  it('media 部件在 createFig 就被拒，并点名 B5', () => {
    const proto: FigProto = {
      kind: 'poster',
      engine: 'fig',
      bones: [{ id: 'root', parent: null, at: [0, 0], angle: 0, len: 0 }],
      parts: [
        {
          id: 'art',
          bone: 'root',
          box: { x: 0, y: 0, w: 10, h: 10 },
          paint: { type: 'media', src: 'media/art.png' },
        },
      ],
    };
    expect(() => createFig(proto)).toThrow(/B5/);
  });

  it('父骨不在前面时，解释器也不静默当根骨', () => {
    const broken = {
      ...armProto(),
      bones: [armProto().bones[1], armProto().bones[0]],
    } as unknown as FigProto;
    expect(() => measureFig(broken, undefined)).toThrow(/父/);
  });

  it('fig 没有构造参数：spec 只收空对象，写进宽高也拒', () => {
    // 宽高归 part.box，构造参数通道为空。这条挡的是"顺手把尺寸塞回 spec"。
    const { spec } = createFig(card());
    expect(spec.safeParse({}).success).toBe(true);
    expect(spec.safeParse({ w: 320 }).success).toBe(false);
  });
});
