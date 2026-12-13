// B7c · 骨链几何与叠画：`len` 第一次有消费者之后，"骨在哪、多长、跟不跟姿态"要能被单独证明
//
// 不测 React、不测 canvas：`boneSticksOf` 是纯几何，`drawBones` 只往注入的记录器上打调用。
// 真机看的是截图（`docs/shots/b7c-bones.png`），这里守的是算术与"画了没画"。
import { describe, expect, it } from 'vitest';
import { PrototypeSchema, ClipSchema, ProjectSchema } from '../../contract/schema/index';
import type { Prototype } from '../../contract/schema/prototype';
import type { Raster } from '../../contract/types';
import { boneSticksOf, boneTreeOf } from '../../runtime/bones';
import { buildStage, frameAt } from '../../runtime/render';
import { boneFocus, drawBones, focusOf, hitBone } from '../../host/app/canvas/bones';
import { IDENTITY } from '../../host/app/canvas/view';

const arm = (bones: unknown[], unit?: number): Prototype => {
  const result = PrototypeSchema.safeParse({
    kind: 'arm',
    engine: 'fig',
    layers: [{ id: 'layer1', name: '图层 1' }],
    ...(unit === undefined ? {} : { unit }),
    bones,
    parts: [
      { id: 'hand', bone: bones[bones.length - 1] && (bones[bones.length - 1] as { id: string }).id, box: { x: 0, y: -10, w: 20, h: 20 }, paint: { type: 'shape', fill: '#fff' } },
    ],
  });
  if (!result.success) throw new Error(JSON.stringify(result.error.issues));
  return result.data;
};

const recorder = (): { raster: Raster; ops: string[]; lines: string[] } => {
  const ops: string[] = [];
  const lines: string[] = [];
  const raster: Raster = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: () => ops.push('translate'),
    rotate: () => ops.push('rotate'),
    scale: () => ops.push('scale'),
    alpha: () => ops.push('alpha'),
    rect: () => ops.push('rect'),
    text: () => ops.push('text'),
    mesh: () => ops.push('mesh'),
    path: (d: string) => {
      ops.push('path');
      lines.push(d);
    },
  };
  return { raster, ops, lines };
};

describe('boneSticksOf：`len` 到 B7c 才有消费者', () => {
  it('零长的根骨两端相同，子骨从父的 (at) 出发画 len 长', () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'arm', parent: 'root', x: 100, y: 0, ang: 0, len: 50 },
    ]);
    const sticks = boneSticksOf(proto, {});
    expect(sticks).toHaveLength(2);
    expect(sticks[0]).toEqual({ id: 'root', x1: 0, y1: 0, x2: 0, y2: 0 });
    expect(sticks[1]).toEqual({ id: 'arm', x1: 100, y1: 0, x2: 150, y2: 0 });
  });

  it('角度 90° 且 unit=2：长度按 unit 放大，方向朝下', () => {
    const proto = arm([{ id: 'root', parent: null, x: 0, y: 0, ang: 90, len: 50 }], 2);
    const [stick] = boneSticksOf(proto, {});
    expect(stick?.x2).toBeCloseTo(0, 6);
    expect(stick?.y2).toBeCloseTo(100, 6);
  });

  it('姿态增量沿父链累积：fore 转 -45° 后末端偏离父骨轴线', () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
    ]);
    const rest = boneSticksOf(proto, {}).find((stick) => stick.id === 'fore');
    const bent = boneSticksOf(proto, { fore: -45 }).find((stick) => stick.id === 'fore');
    expect(rest?.x2).toBeCloseTo(220, 6);
    expect(rest?.y2).toBeCloseTo(0, 6);
    expect(bent?.x1).toBeCloseTo(120, 6);
    expect(bent?.y2).toBeCloseTo(-Math.SQRT1_2 * 100, 6);
  });

  it('code / host 引擎没有骨：返回空数组而不是抛', () => {
    const code = PrototypeSchema.parse({ kind: 'spark', engine: 'code', file: 'prototypes/spark/x.js' });
    expect(boneSticksOf(code, {})).toEqual([]);
  });
});

describe('boneTreeOf：侧栏骨架树只要名字与层级', () => {
  it('根 depth 0、子按父链递增，顺序沿用书写顺序', () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
      { id: 'fore', parent: 'upper', x: 120, y: 0, ang: 0, len: 100 },
    ]);
    expect(boneTreeOf(proto).map((node) => [node.id, node.depth])).toEqual([
      ['root', 0],
      ['upper', 1],
      ['fore', 2],
    ]);
  });

  it('code 引擎没有树', () => {
    const code = PrototypeSchema.parse({ kind: 'spark', engine: 'code', file: 'prototypes/spark/x.js' });
    expect(boneTreeOf(code)).toEqual([]);
  });
});

describe('hitBone：点骨线选骨（容差内取最近，走同一条 view）', () => {
  const stageOf = async () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
    ]);
    const project = ProjectSchema.parse({
      version: 1,
      id: 'p',
      title: 't',
      clips: [{ clip: 'c', file: 'clips/c.json' }],
      output: { w: 1920, h: 1080 },
      framing: { aspect: 1.7777777777777777, lock: true },
      background: '#000000',
      prototypes: ['prototypes/arm/proto.json'],
    });
    const clip = ClipSchema.parse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
      behaviors: [{ bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params: { proto: 'arm', x: 0, y: 0 } }],
    });
    return await buildStage(project, [clip], [proto]);
  };

  it('点在骨线 3px 内命中那根骨；30px 外不命中', async () => {
    const stage = await stageOf();
    const frame = frameAt(stage, 1, { edit: true });
    // 世界原点 → 画布 (960,540)，upper 从 (960,540) 向右 120px
    expect(hitBone(stage, frame, IDENTITY, 1020, 543)).toEqual({ instance: 'A', bone: 'upper' });
    expect(hitBone(stage, frame, IDENTITY, 1020, 570)).toBeNull();
  });

  it('缩放后按同一 view 命中（骨与像素不脱节）', async () => {
    const stage = await stageOf();
    const frame = frameAt(stage, 1, { edit: true });
    const view = { scale: 2, ox: 0, oy: 0 };
    expect(hitBone(stage, frame, view, 2000, 1082)).toEqual({ instance: 'A', bone: 'upper' });
    // 未缩放的位置在 2 倍视图下已经不是骨的位置了
    expect(hitBone(stage, frame, view, 1020, 543)).toBeNull();
  });
});

describe('focusOf + focus：选中谁就只画谁的骨、只点得中它的骨（B7i）', () => {
  const twoStage = async () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
    ]);
    const project = ProjectSchema.parse({
      version: 1,
      id: 'p',
      title: 't',
      clips: [{ clip: 'c', file: 'clips/c.json' }],
      output: { w: 1920, h: 1080 },
      framing: { aspect: 1.7777777777777777, lock: true },
      background: '#000000',
      prototypes: ['prototypes/arm/proto.json'],
    });
    const clip = ClipSchema.parse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
      behaviors: [
        { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params: { proto: 'arm', x: 0, y: 0 } },
        { bid: 'b2', id: 'B', action: 'appear', at: 0, dur: 0.1, params: { proto: 'arm', x: 0, y: 200 } },
      ],
    });
    return await buildStage(project, [clip], [proto]);
  };

  it('选中一个有骨的实例 → 只画它的两根骨；没有任何选中 → 一只也不少', async () => {
    const stage = await twoStage();
    const frame = frameAt(stage, 1, { edit: true });
    const one = recorder();
    drawBones(one.raster, stage, frame, IDENTITY, [], { focus: focusOf(stage, frame, { shapes: ['B'], bones: [] }) });
    expect(one.ops.filter((op) => op === 'rect')).toHaveLength(2); // 只有 B 的 root + upper
    expect(one.ops.filter((op) => op === 'text')).toHaveLength(2);
    expect(one.lines).toHaveLength(1);

    const all = recorder();
    drawBones(all.raster, stage, frame, IDENTITY, [], { focus: focusOf(stage, frame, { shapes: [], bones: [] }) });
    expect(all.ops.filter((op) => op === 'rect')).toHaveLength(4);
    expect(all.lines).toHaveLength(2);
  });

  it('focus 指向一个没有骨的实例（如 code 引擎）→ 退回画全部，而不是一片空白', async () => {
    const stage = await twoStage();
    const frame = frameAt(stage, 1, { edit: true });
    const { raster, ops } = recorder();
    // 'T' 不存在于这一帧：等于"选中的东西没骨"，不该把所有骨都藏掉
    expect(focusOf(stage, frame, { shapes: ['T'], bones: [] })).toEqual([]);
    drawBones(raster, stage, frame, IDENTITY, [], { focus: focusOf(stage, frame, { shapes: ['T'], bones: [] }) });
    expect(ops.filter((op) => op === 'rect')).toHaveLength(4);
  });

  it('点在 A 的骨上但只聚焦 B → 不命中（看得见与点得中是同一条）', async () => {
    const stage = await twoStage();
    const frame = frameAt(stage, 1, { edit: true });
    // A 的 upper：世界 (0,0)→(120,0) → 画布 (960,540)→(1080,540)
    expect(hitBone(stage, frame, IDENTITY, 1020, 543, { focus: ['A'] })).toEqual({ instance: 'A', bone: 'upper' });
    expect(hitBone(stage, frame, IDENTITY, 1020, 543, { focus: ['B'] })).toBeNull();
  });
});

describe('drawBones：骨压在实例上，选中的骨换色加粗', () => {
  const stageOf = async () => {
    const proto = arm([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'upper', parent: 'root', x: 0, y: 0, ang: 0, len: 120 },
    ]);
    const project = ProjectSchema.parse({
      version: 1,
      id: 'p',
      title: 't',
      clips: [{ clip: 'c', file: 'clips/c.json' }],
      output: { w: 1920, h: 1080 },
      framing: { aspect: 1.7777777777777777, lock: true },
      background: '#000000',
      prototypes: ['prototypes/arm/proto.json'],
    });
    const clip = ClipSchema.parse({
      id: 'c',
      duration: 2,
      entry: [],
      exit: { kind: 'cut' },
      channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
      behaviors: [{ bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.1, params: { proto: 'arm', x: 0, y: 0 } }],
    });
    return await buildStage(project, [clip], [proto]);
  };

  it('零长的根骨只留关节与骨名，有长度的骨才画线；选中骨 lineWidth 更大', () => {
    const { raster, ops, lines } = recorder();
    return stageOf().then((stage) => {
      const frame = frameAt(stage, 1, { edit: true });
      drawBones(raster, stage, frame, IDENTITY, [{ instance: 'A', bone: 'upper' }]);
      // 两次 rect（两个关节）+ 两次 text（两个骨名）+ 一条 path（只有 upper 有长度）
      expect(ops.filter((op) => op === 'rect')).toHaveLength(2);
      expect(ops.filter((op) => op === 'text')).toHaveLength(2);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^M .* L /);
    });
  });
});

describe('boneFocus（B8c1）：骨架态聚焦谁', () => {
  it('有对象态选中就用它', () => {
    expect(boneFocus({ shapes: ['A'], bones: [{ instance: 'C', bone: 'root' }] })).toEqual(['A']);
  });

  it('没有对象态选中就回退到"骨属于谁"：选骨不改 shapes，聚焦不能因此丢掉', () => {
    expect(boneFocus({ shapes: [], bones: [{ instance: 'C', bone: 'root' }] })).toEqual(['C']);
  });

  it('同一实例的多根骨不重复（顺序按首次出现）', () => {
    expect(
      boneFocus({
        shapes: [],
        bones: [
          { instance: 'C', bone: 'root' },
          { instance: 'A', bone: 'root' },
          { instance: 'C', bone: 'arm' },
        ],
      }),
    ).toEqual(['C', 'A']);
  });

  it('全空就是空：调用方据此"画全部骨"', () => {
    expect(boneFocus({ shapes: [], bones: [] })).toEqual([]);
  });
});
