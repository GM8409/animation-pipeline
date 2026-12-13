// B4d · 视差层 `depth`（arch-3 F2 第 4 条 / `docs/refs/draw-facts.md` R5）
//
// 要钉三件事，少一件就有一半是假绿：
//   ① 纯函数两端等价（depth=1 就是原取景，depth=0 完全不动），中间线性；
//   ② `depth` **不进世界盒、不进 hash 之外的东西**：同一 t 改 depth，`view.box` 必须逐个相等；
//   ③ 画布上真的分开了：同一个 clip 两个实例，一个 depth 0 一个 1，ops 里出现两套 translate/scale。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { AppearParamsSchema } from '../../contract/schema/verbs';
import { validate } from '../../contract/validate';
import type { Box, Raster } from '../../contract/types';
import { buildStage, camOf, frameAt, layoutFor, render, screenBoxOf } from '../../runtime/render';
import { withCamBlocks } from '../../runtime/channels';
import { parallaxCam, toScreen } from '../../runtime/framing';

const demo = <T>(relative: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(
    readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8'),
  ) as unknown;
  const result = validate(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const baseClip = (): Clip => demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');

const stageOf = async (clip: Clip) => {
  const project = demo<Project>('project.json', ProjectSchema, 'project.json');
  const prototypes = ['prototypes/card/proto.json', 'prototypes/text/proto.json'].map((relative) =>
    demo<Prototype>(relative, PrototypeSchema, relative),
  );
  return await buildStage(project, [clip], prototypes);
};

const clipped = (clip: Clip): Clip => {
  const result = validate(ClipSchema, JSON.parse(JSON.stringify(clip)) as unknown, 'clips/x.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

/** 把某一个实例的 appear 改成带 `depth`（其余行为不动）。 */
const withDepth = (clip: Clip, id: string, depth: number): Clip => {
  const copy = clipped(clip);
  const birth = copy.behaviors.find((b) => b.action === 'appear' && b.id === id);
  if (birth === undefined) throw new Error(`夹具里没有 "${id}" 的 appear`);
  birth.params = { ...birth.params, depth };
  return clipped(copy);
};

const wide: Box = { x: -960, y: -540, w: 1920, h: 1080 };
const offCentre: Box = { x: 0, y: 0, w: 960, h: 540 };

const withCam = (clip: Clip, keys: { at: number; rect: Box }[]): Clip =>
  clipped(withCamBlocks(clip, keys.map((key, i) => ({ bid: `k${i}`, at: key.at, rect: key.rect }))));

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

describe('parallaxCam · 两端等价、中间线性', () => {
  it('depth=1 原样返回 cam（同引用），depth=0 原样返回 base', () => {
    expect(parallaxCam(wide, offCentre, 1)).toBe(offCentre);
    expect(parallaxCam(wide, offCentre, 0)).toBe(wide);
  });

  it('depth=0.5 逐分量取中值', () => {
    expect(parallaxCam(wide, offCentre, 0.5)).toEqual({ x: -480, y: -270, w: 1440, h: 810 });
  });

  it('越界直接拒（schema 之外的第二道闸，运行时自己也算）', () => {
    expect(() => parallaxCam(wide, offCentre, 1.01)).toThrow(/\[0, 1\]/);
    expect(() => parallaxCam(wide, offCentre, -0.01)).toThrow(/\[0, 1\]/);
  });
});

describe('schema · depth 是 [0,1] 的可选单值', () => {
  it('0 / 0.4 / 1 都过，不写也过', () => {
    for (const depth of [0, 0.4, 1, undefined]) {
      expect(AppearParamsSchema.safeParse({ proto: 'card', depth }).success).toBe(true);
    }
  });

  it('>1 与 <0 都拒，且报在 depth 上', () => {
    for (const depth of [1.2, -0.1]) {
      const result = AppearParamsSchema.safeParse({ proto: 'card', depth });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(['depth']);
    }
  });

  it('Clip 层不锁 params（B1 的决定）：越界靠求值期的动词 schema 拦，不静默画出来', async () => {
    // 这份 clip 能过 `ClipSchema`（params 是 record(unknown)），所以坏值必须在求值时炸——
    // 要是这里不炸，坏 depth 就会被 `?? 1` 之外的地方悄悄吃掉，画面上没人知道。
    const stage = await stageOf(withDepth(baseClip(), 'A', 1.5));
    expect(() => frameAt(stage, 0.1)).toThrow(/depth/);
  });
});

describe('求值 · 默认 1，写多少就是多少', () => {
  it('不写 depth → 1（画面上与 B4c 完全一样）', async () => {
    const frame = frameAt(await stageOf(baseClip()), 1.2);
    expect(frame.instances.every((view) => view.depth === 1)).toBe(true);
  });

  it('写 0 → 0，写 0.35 → 0.35', async () => {
    const zero = frameAt(await stageOf(withDepth(baseClip(), 'A', 0)), 1.2);
    expect(zero.instances.find((view) => view.id === 'A')?.depth).toBe(0);
    const mid = frameAt(await stageOf(withDepth(baseClip(), 'A', 0.35)), 1.2);
    expect(mid.instances.find((view) => view.id === 'A')?.depth).toBe(0.35);
  });
});

describe('世界不动 · depth 不进盒子，但进 hash（画法变了）', () => {
  const keys = [
    { at: 0, rect: wide },
    { at: 3, rect: offCentre },
  ];

  it('同一 t 只改 depth：view.box 逐个相等，callHash 必须不同', async () => {
    const near = await stageOf(withCam(withDepth(baseClip(), 'A', 1), keys));
    const far = await stageOf(withCam(withDepth(baseClip(), 'A', 0), keys));
    const a = frameAt(near, 1.2);
    const b = frameAt(far, 1.2);
    expect(b.instances.map((view) => view.box)).toEqual(a.instances.map((view) => view.box));
    // z 序只看 `z`，不看 `depth`：顺序不动
    expect(b.instances.map((view) => view.id)).toEqual(a.instances.map((view) => view.id));
    expect(b.callHash).not.toBe(a.callHash);
  });
});

describe('画布 · 同一帧两套取景（逐实例变换）', () => {
  // 第二个 key 放在 0.5：t=1.2 已夹在端点，取景就是 offCentre（scale 2、无 letterbox 偏移），
  // 期望值不用算插值，红的时候能一眼看出是"取景取错"还是"逐实例没生效"。
  const keys = [
    { at: 0, rect: wide },
    { at: 0.5, rect: offCentre },
  ];

  it('A 不跟（translate 960,540 / scale 1），T:line1 全跟（translate 0,0 / scale 2）', async () => {
    const clip = withDepth(withCam(baseClip(), keys), 'A', 0);
    const stage = await stageOf(clip);
    const { raster, ops } = recorder();
    render(stage, raster, 1.2);
    // 与 render 的逐实例推导一致：depth=0 用起始 key（wide，scale 1），depth=1 用 t=1.2 的取景
    expect(ops).toContain('translate 960,540');
    expect(ops).toContain('translate 0,0');
    expect(ops).toContain('scale 1');
    expect(ops).toContain('scale 2');
    // 底色仍然只有一笔，且整块输出
    expect(ops.filter((op) => op.startsWith('rect 0,0,1920,1080'))).toHaveLength(1);
  });

  it('屏幕盒与 render 同一份取景：depth=0 停在 600,440，depth=1 被推出左边', async () => {
    const stage = await stageOf(withCam(withDepth(baseClip(), 'A', 0), keys));
    const worldBox: Box = { x: -360, y: -100, w: 320, h: 200 };
    expect(screenBoxOf(stage, 1.2, worldBox, undefined, 0)).toEqual({
      x: 600,
      y: 440,
      w: 320,
      h: 200,
    });
    // 取景 (0,0,960,540) → scale 2、无 letterbox：(−360−0)*2、(−100−0)*2
    expect(screenBoxOf(stage, 1.2, worldBox, undefined, 1)).toEqual({
      x: -720,
      y: -200,
      w: 640,
      h: 400,
    });
  });

  it('不写 depth 的老工程：逐实例取景全部等于整体取景（画面与 B4c 一致）', async () => {
    const stage = await stageOf(withCam(baseClip(), keys));
    const worldBox: Box = { x: -360, y: -100, w: 320, h: 200 };
    // 直接比数值：depth=1 的屏幕盒必须等于"整体 layout 一次算"的结果。
    // 不数 ops——fig.draw 内部也有 translate/scale，计数会混进第二层。
    const whole = toScreen(worldBox, camOf(stage, 1.2), layoutFor(stage, 1.2));
    const perInstance = screenBoxOf(stage, 1.2, worldBox, undefined, 1);
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      expect(perInstance[key]).toBeCloseTo(whole[key], 4);
    }
  });
});
