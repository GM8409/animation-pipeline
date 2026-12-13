// B1c · 一帧：账本的求值 → 盒子 → 调用序列 → hash；编辑态与纯度的最小验证
//
// 这里的每条断言都能在"基线红"时指出是人还是数的错：
//   · `callHash` 相等 → 两次算的是同一件事；
//   · `calls` 可读   → 不等时能看出"哪一条多了"；
//   · `box` 相等     → measure 与 draw 没打架（todo-2 风险 2）。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import type { Raster } from '../../contract/types';
import { buildStage, frameAt, layoutFor, render, screenBoxOf } from '../../runtime/render';
import { withCamBlocks } from '../../runtime/channels';
import { callHashOf, canonical, hash64 } from '../../runtime/hash';
import { layoutOf, toScreen } from '../../runtime/framing';

const demo = <T>(relative: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(
    readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8'),
  ) as unknown;
  const result = validate(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const stageOf = async (clip?: unknown) => {
  const project = demo<Project>('project.json', ProjectSchema, 'project.json');
  const intro = clip ?? demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
  const prototypes = ['prototypes/card/proto.json', 'prototypes/text/proto.json'].map((relative) =>
    demo<Prototype>(relative, PrototypeSchema, relative),
  );
  return await buildStage(project, [intro as Clip], prototypes);
};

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
    mesh: (points, faces, wires) => ops.push(`mesh ${points.length}/${faces.length}/${wires.length}`),
  };
  return { raster, ops };
}

describe('frameAt · 盒子与调用序列', () => {
  it('t=0：只有 A 在场，盒子 = at + 本地量，调用是 measure 后 draw', async () => {
    const stage = await stageOf();
    const frame = frameAt(stage, 0);
    expect(frame.instances.map((view) => view.id)).toEqual(['A']);
    expect(frame.instances[0]?.box).toEqual({ x: -360, y: -100, w: 320, h: 200 });
    expect(frame.calls.map((call) => `${call.id}:${call.entry}`)).toEqual(['A:measure', 'A:draw']);
  });

  it('t=2.9：两个实例都在，且 T:line1 用 text 原型', async () => {
    const stage = await stageOf();
    const frame = frameAt(stage, 2.9);
    expect(frame.instances.map((view) => `${view.id}@${view.proto}`)).toEqual(['A@card', 'T:line1@text']);
  });

  it('move 到位后盒子跟着位置走（不是原地画）', async () => {
    const stage = await stageOf();
    expect(frameAt(stage, 0.4).instances[0]?.box.x).toBe(-360);
    expect(frameAt(stage, 1.6).instances[0]?.box.x).toBe(-160);
  });
});

describe('纯度 · 同一 t 三次 frameAt 完全相等', () => {
  it('callHash / calls / instances 三者都相等', async () => {
    const stage = await stageOf();
    const a = frameAt(stage, 1.1);
    const b = frameAt(stage, 1.1);
    const c = frameAt(stage, 1.1);
    expect(b.callHash).toBe(a.callHash);
    expect(c.callHash).toBe(a.callHash);
    expect(b.calls).toEqual(a.calls);
    expect(c.instances).toEqual(a.instances);
  });

  it('不同 t 的 hash 不同（否则基线网分不出帧）', async () => {
    const stage = await stageOf();
    expect(frameAt(stage, 0).callHash).not.toBe(frameAt(stage, 0.5).callHash);
    expect(frameAt(stage, 0.5).callHash).not.toBe(frameAt(stage, 1).callHash);
  });

  it('只改一个落点，hash 就不同（改的是内容，不是写法）', async () => {
    const base = demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
    const moved = JSON.parse(JSON.stringify(base)) as Clip;
    const move = moved.behaviors.find((behavior) => behavior.action === 'move');
    if (move === undefined) throw new Error('夹具里没有 move');
    move.params = { to: { x: -159, y: -100 }, ease: 'inOut' };

    const a = frameAt(await stageOf(base), 1.6);
    const b = frameAt(await stageOf(moved), 1.6);
    expect(b.callHash).not.toBe(a.callHash);
    expect(b.instances[0]?.box.x).toBe(-159);
  });
});

describe('编辑态 · 同一个函数一个开关（D11）', () => {
  it('T:line1 在 1.0 才入场：t=0.5 看不到，edit 时看得到', async () => {
    const stage = await stageOf();
    expect(frameAt(stage, 0.5).instances.map((view) => view.id)).toEqual(['A']);
    expect(frameAt(stage, 0.5, { edit: true }).instances.map((view) => view.id)).toEqual([
      'A',
      'T:line1',
    ]);
  });

  it('edit 不改别的动作：A 的位置仍按 t 求值', async () => {
    const stage = await stageOf();
    expect(frameAt(stage, 0.8, { edit: true }).instances[0]?.box.x).toBeCloseTo(-260, 6);
  });
});

describe('render · 世界 → 画布', () => {
  it('先按 letterbox 平移与缩放，再逐个实例 save / alpha / draw', async () => {
    const stage = await stageOf();
    const { raster, ops } = recorder();
    render(stage, raster, 0);
    // 头三笔是铺底色（视口越界时露出的必须是工程底色，todo-5 验收 5）；
    // 之后才是 letterbox 平移与缩放：demo 的取景 1920×1080、输出也是 1920×1080，scale=1；
    // 平移量来自取景原点 (-960,-540)，不是 0——这一条就是"取景不是身份变换"的证据。
    expect(ops.slice(0, 3)).toEqual(['save', 'rect 0,0,1920,1080 #101014', 'restore']);
    expect(ops.slice(3, 6)).toEqual(['save', 'translate 960,540', 'scale 1']);
    expect(ops).toContain('alpha 0');
    expect(ops).toContain('mesh 32/1/0');
    expect(ops[0]).toBe('save');
    expect(ops[ops.length - 1]).toBe('restore');
  });

  it('视口完全移出世界：底色照铺，实例被移出画面（不是白底）', async () => {
    const stage = await stageOf();
    const { raster, ops } = recorder();
    render(stage, raster, 0, { cam: { x: 100000, y: 100000, w: 1920, h: 1080 } });
    expect(ops[1]).toBe('rect 0,0,1920,1080 #101014');
    // 世界原点被推到画布外：平移量 = −取景原点（scale=1），即 −100000
    expect(ops).toContain('translate -100000,-100000');
  });

  it('type 的逐字揭示真的走到画布上（不是只改了 instances）', async () => {
    const stage = await stageOf();
    const at = (t: number): string[] => {
      const { raster, ops } = recorder();
      render(stage, raster, t);
      return ops.filter((op) => op.startsWith('text '));
    };
    const early = at(1.2);
    const late = at(2.6);
    expect(early).toHaveLength(1);
    // 文本画法改成“一行一个绘制 op”后，整句 11 字在 480 宽的盒里会分成 2 行；
    // 逐字揭示改的仍是同一个 content.text，拼接后必须还是完整句子。
    expect(late).toHaveLength(2);
    const shown = (ops: readonly string[]): string => ops.map((op) => op.split(' ')[1] ?? '').join('');
    // t=1.2：进度 1/3，7 个字露出 3 个；t=2.6：整句
    expect(shown(early)).toContain('一条可');
    expect(shown(late)).toContain('一条可确定性重放的片子');
  });

  it('屏幕盒 = 世界盒按取景折算（同尺寸输出时只是平移）', async () => {
    const stage = await stageOf();
    expect(layoutFor(stage, 0)).toMatchObject({ scale: 1, x: 0, y: 0 });
    expect(screenBoxOf(stage, 0, { x: -360, y: -100, w: 320, h: 200 })).toEqual({
      x: 600,
      y: 440,
      w: 320,
      h: 200,
    });
  });
});

describe('多关键帧 · 世界不动、输出会变（todo-5 验收 1+2）', () => {
  const wide = { x: -960, y: -540, w: 1920, h: 1080 };
  const tight = { x: -480, y: -270, w: 960, h: 540 };

  const withCam = (base: Clip, keys: { at: number; rect: typeof wide }[]): Clip => {
    const blocks = keys.map((key, i) => ({ bid: `k${i}`, at: key.at, rect: key.rect }));
    const result = validate(ClipSchema, withCamBlocks(base, blocks), 'clips/c1.json');
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.data;
  };

  it('两个 key 能建台（B1 的"多 key 直接拒"已拆），layout 按 t 插值', async () => {
    const base = demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
    const stage = await stageOf(withCam(base, [{ at: 0, rect: wide }, { at: 3, rect: tight }]));
    expect(layoutFor(stage, 0).scale).toBe(1);
    // 960 宽铺进 1920：scale 2
    expect(layoutFor(stage, 3).scale).toBe(2);
    // 半路：宽 (1920+960)/2 = 1440 → scale = 1920/1440 = 4/3（线性，不是"到点才变"）
    expect(layoutFor(stage, 1.5).scale).toBeCloseTo(4 / 3, 9);
  });

  it('同一刻推镜：实例盒子逐个不变，callHash 必须变', async () => {
    const base = demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
    const pushed = withCam(base, [{ at: 0, rect: wide }, { at: 0.5, rect: tight }]);
    const before = frameAt(await stageOf(base), 1.2);
    const after = frameAt(await stageOf(pushed), 1.2);
    // 世界不动：view.box 是世界盒，跟取景无关
    expect(after.instances.map((view) => view.box)).toEqual(before.instances.map((view) => view.box));
    // 输出会变：hash 吃 cam（B4a 改的口径），否则这条验收永远假绿
    expect(after.callHash).not.toBe(before.callHash);
  });

  it('屏幕盒跟着取景走：推近 2 倍，同一个世界盒变成 2 倍大', async () => {
    const base = demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
    const stage = await stageOf(withCam(base, [{ at: 0, rect: wide }, { at: 0.5, rect: tight }]));
    const shot = screenBoxOf(stage, 1.2, { x: -360, y: -100, w: 320, h: 200 });
    // 取景 = (-480,-270,960,540)，scale 2、无 letterbox 偏移：x=(-360+480)*2=240，y=(-100+270)*2=340
    expect(shot).toEqual({ x: 240, y: 340, w: 640, h: 400 });
  });
});

describe('hash · 规范化与稳定性', () => {
  it('键顺序不影响 hash（写法不同、内容相同）', () => {
    expect(canonical({ a: 1, b: 2 })).toBe(canonical({ b: 2, a: 1 }));
    expect(hash64('x')).toHaveLength(16);
    expect(hash64('x')).toBe(hash64('x'));
    expect(hash64('x')).not.toBe(hash64('y'));
  });

  it('空调用序列也有确定的 hash', () => {
    expect(callHashOf([])).toBe(hash64('[]'));
  });
});

describe('framing · letterbox 只有一条 scale', () => {
  it('同比例：铺满，无偏移', () => {
    const layout = layoutOf({ x: 0, y: 0, w: 1920, h: 1080 }, { w: 960, h: 540 });
    expect(layout).toMatchObject({ scale: 0.5, x: 0, y: 0 });
  });

  it('输出更扁：左右留黑，取景居中', () => {
    const layout = layoutOf({ x: 0, y: 0, w: 1920, h: 1080 }, { w: 1920, h: 1000 });
    expect(layout.scale).toBeCloseTo(1000 / 1080, 9);
    expect(layout.y).toBeCloseTo(0, 9);
    expect(layout.x).toBeCloseTo((1920 - 1920 * layout.scale) / 2, 9);
  });

  it('取景原点映射到画布原点（含偏移）', () => {
    const camRect = { x: -960, y: -540, w: 1920, h: 1080 };
    const layout = layoutOf(camRect, { w: 960, h: 540 });
    expect(toScreen({ x: -960, y: -540, w: 10, h: 10 }, camRect, layout)).toEqual({
      x: 0,
      y: 0,
      w: 5,
      h: 5,
    });
  });

  it('宽高为 0 的取景直接拒（否则 scale 是 Infinity）', () => {
    expect(() => layoutOf({ x: 0, y: 0, w: 0, h: 100 }, { w: 10, h: 10 })).toThrow(/宽高必须为正/);
  });
});
