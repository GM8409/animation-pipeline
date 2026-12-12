// @vitest-environment happy-dom
// B3b · 孤岛与命中：命令式画布在这一层能不能"只被点名才画"
//
// 为什么注入 `raster` 而不是让它建 canvas：happy-dom 没有 2D context（`getContext('2d')` 返回 null），
// 那样每条用例都只能 skip。注入一个记录器，验的就是"render 真的把调用打出去了"。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import type { Raster } from '../../contract/types';
import { buildStage, frameAt, screenBoxOf } from '../../runtime/render';
import { createIsland } from '../../host/app/canvas/island';
import { pickAt, toCanvasPoint } from '../../host/app/canvas/interact';
import { perf } from '../../host/perf';

const demo = <T>(relative: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(readFileSync(path.join(process.cwd(), 'projects/demo', relative), 'utf8')) as unknown;
  const result = validate<T>(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const stageOf = async () => {
  const project = demo<Project>('project.json', ProjectSchema, 'project.json');
  const intro = demo<Clip>('clips/intro.json', ClipSchema, 'clips/intro.json');
  const prototypes = ['prototypes/card/proto.json', 'prototypes/text/proto.json'].map((relative) =>
    demo<Prototype>(relative, PrototypeSchema, relative),
  );
  return await buildStage(project, [intro], prototypes);
};

const recorder = (): { raster: Raster; ops: string[] } => {
  const ops: string[] = [];
  const raster: Raster = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: () => ops.push('translate'),
    rotate: () => ops.push('rotate'),
    scale: () => ops.push('scale'),
    alpha: () => ops.push('alpha'),
    rect: () => ops.push('rect'),
    path: () => ops.push('path'),
    text: () => ops.push('text'),
    mesh: () => ops.push('mesh'),
  };
  return { raster, ops };
};

const hostOf = (): HTMLDivElement => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  return host;
};

describe('createIsland', () => {
  it('建一张输出尺寸的 canvas；render 真的画了东西，且帧号进 __perf', async () => {
    const stage = await stageOf();
    const { raster, ops } = recorder();
    const host = hostOf();
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster });

    expect(island.canvas.width).toBe(1920);
    expect(island.canvas.height).toBe(1080);
    expect(host.contains(island.canvas)).toBe(true);

    const before = perf().frames;
    const frame = island.render(1);
    expect(ops.length).toBeGreaterThan(0);
    expect(frame.callHash).not.toBe('');
    expect(perf().frames).toBe(before + 1);
    expect(perf().lastHash).toBe(frame.callHash);

    island.destroy();
  });

  it('不点名就不画：建完之后 ops 为空（"每帧自动画"是 React 的活，不是这里的）', async () => {
    const stage = await stageOf();
    const { raster, ops } = recorder();
    const host = hostOf();
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster });
    expect(ops).toEqual([]);
    island.destroy();
  });

  it('命中用"上一次画的那一帧"的 t：A 的盒子中心点得到 A，画布角落得到 null', async () => {
    const stage = await stageOf();
    const host = hostOf();
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster: recorder().raster });

    const frame = island.render(1);
    const a = frame.instances.find((view) => view.id === 'A');
    expect(a).toBeDefined();
    const box = screenBoxOf(stage, 1, a!.box);

    // 用**左边界 + 2px** 而不是中心：`appear` 在 t=0 时盒子是零尺寸，
    // 中心点在"t=0 的帧"里也可能成立（盒子退化成一点）。撞红验过：
    // 把 `lastFrame` 换成 `frameAt(stage, 0)`，这条就红。
    expect(island.hit(box.x + 2, box.y + box.h / 2)).toBe('A');
    expect(island.hit(1, 1)).toBe(null);
    expect(island.t()).toBe(1);
    island.destroy();
  });

  it('resize 只改画布像素尺寸，并且会补一帧（改尺寸会清空画布）', async () => {
    const stage = await stageOf();
    const { raster, ops } = recorder();
    const host = hostOf();
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster });
    island.render(1);
    const drawn = ops.length;
    island.resize(960, 540);
    expect(island.canvas.width).toBe(960);
    expect(ops.length).toBeGreaterThan(drawn);
    island.destroy();
  });
});

describe('三态的像素面（B6a）', () => {
  it('only 只少画实例，不动 frame 与 hash：基线不会因"当时选中谁"漂', async () => {
    const stage = await stageOf();
    const full = recorder();
    const islandFull = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster: full.raster });
    const frameFull = islandFull.render(2.6);

    const part = recorder();
    const islandPart = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster: part.raster });
    const framePart = islandPart.render(2.6, { only: new Set(['A']) });

    expect(framePart.callHash).toBe(frameFull.callHash);
    expect(framePart.instances.length).toBe(frameFull.instances.length);
    // 不能数 translate：fig 内部每根骨也 translate。少画一个实例 = 整份绘制调用变短。
    expect(part.ops.length).toBeLessThan(full.ops.length);
    islandFull.destroy();
    islandPart.destroy();
  });

  it('作用域外的不抢点击（B8c1）：only 只剩 A 时，点 T:line1 的盒子里侧点不到它', async () => {
    const stage = await stageOf();
    const island = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster: recorder().raster });
    const frame = island.render(2.6, { only: new Set(['A']) });

    const text = frame.instances.find((view) => view.id === 'T:line1');
    expect(text).toBeDefined();
    const box = screenBoxOf(stage, 2.6, text!.box);
    const hits = island.hitAll(box.x + box.w / 2, box.y + box.h / 2);
    // 这一帧里 T:line1 一个像素都没画（only 之外），点得到它就是"点中了看不见的东西"。
    expect(hits).not.toContain('T:line1');
    island.destroy();
  });

  it('作用域内的仍然点得中（B8c1）：same only，A 的盒子里侧照样是 A', async () => {
    const stage = await stageOf();
    const island = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster: recorder().raster });
    const frame = island.render(2.6, { only: new Set(['A']) });
    const a = frame.instances.find((view) => view.id === 'A');
    const box = screenBoxOf(stage, 2.6, a!.box);
    // 命中必须跟着**同一个作用域**走：过滤成"谁都不中"是把 bug 换成另一个 bug。
    expect(island.hitAll(box.x + 2, box.y + 2)).toContain('A');
    island.destroy();
  });

  it('overlay 在帧之后画；hitAll 从上层到下层全给（hit 只取第一个）', async () => {    const stage = await stageOf();
    const { raster, ops } = recorder();
    const island = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster });
    const frame = island.render(1, {
      overlay: () => {
        ops.push('overlay');
      },
    });
    expect(ops[ops.length - 1]).toBe('overlay');

    const a = frame.instances.find((view) => view.id === 'A');
    expect(a).toBeDefined();
    const box = screenBoxOf(stage, 1, a!.box);
    const hits = island.hitAll(box.x + 2, box.y + 2);
    expect(hits[0]).toBe('A');
    expect(island.hit(box.x + 2, box.y + 2)).toBe(hits[0]);
    island.destroy();
  });

  it('edit 口径（D11）：同 t 下编辑态是完成值，且能选中"还没入场"的实例', async () => {
    const stage = await stageOf();
    const island = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster: recorder().raster });

    // t=0：A 的 appear 才刚开始，播放口径下几乎全透明
    const played = island.render(0);
    const aPlaying = played.instances.find((view) => view.id === 'A');
    expect(aPlaying).toBeDefined();
    expect(aPlaying!.alpha).toBeLessThanOrEqual(0.01);
    const box = screenBoxOf(stage, 0, aPlaying!.box);
    expect(island.hit(box.x + 2, box.y + 2)).toBe(null);

    // 同一 t 换成编辑口径：入场视为已完成，看得见也点得中
    const edited = island.render(0, { edit: true });
    const aEdited = edited.instances.find((view) => view.id === 'A');
    expect(aEdited!.alpha).toBe(1);
    expect(island.hit(box.x + 2, box.y + 2)).toBe('A');

    // 口径只属于编辑器这一帧：再按播放口径画回去，值要退回中间态（不许被上一次污染）
    const again = island.render(0);
    expect(again.instances.find((view) => view.id === 'A')!.alpha).toBe(aPlaying!.alpha);
    island.destroy();
  });

  it('视图缩放（B7b）：像素翻倍之后，命中跟着逆变换走，还是同一个实例', async () => {
    const stage = await stageOf();
    const island = createIsland({ container: hostOf(), width: 1920, height: 1080, stage, raster: recorder().raster });

    const plain = island.render(1.2);
    const a = plain.instances.find((view) => view.id === 'A')!;
    const box = screenBoxOf(stage, 1.2, a.box);
    const px = box.x + 4;
    const py = box.y + 4;
    expect(island.hit(px, py)).toBe('A');

    // 2 倍放大、无平移：原来 (px,py) 那个点在屏幕上跑到 (2px, 2py)
    island.render(1.2, { view: { scale: 2, ox: 0, oy: 0 } });
    expect(island.hit(px * 2, py * 2)).toBe('A');
    // 原来的位置现在落到"世界更靠左上"的地方，不该再命中那张卡
    expect(island.hit(px, py)).toBeNull();
    island.destroy();
  });
});
describe('pickAt / toCanvasPoint', () => {
  it('pickAt 与 island.hit 同一答案（两份实现会漂，所以只留一份判据）', async () => {
    const stage = await stageOf();
    const frame = frameAt(stage, 1);
    const a = frame.instances.find((view) => view.id === 'A')!;
    const box = screenBoxOf(stage, 1, a.box);
    expect(pickAt(stage, 1, { x: box.x + 2, y: box.y + 2 })).toBe('A');
  });

  it('透明实例点不中（alpha ≤ 0.01）：不可见的别抢点击', async () => {
    const stage = await stageOf();
    const frame = frameAt(stage, 0);
    const a = frame.instances.find((view) => view.id === 'A');
    expect(a).toBeDefined();
    expect(a!.alpha).toBeLessThanOrEqual(0.01);
    const box = screenBoxOf(stage, 0, a!.box);
    expect(pickAt(stage, 0, { x: box.x + 1, y: box.y + 1 })).toBe(null);
  });

  it('CSS 缩放：画布 1920 宽显示成 960，点 (480,270) 对应画布 (960,540)', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    // happy-dom 没有布局：矩形要手动给，否则 getBoundingClientRect 全是 0
    canvas.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: 960, height: 540 }) as DOMRect;
    expect(toCanvasPoint(canvas, { clientX: 480, clientY: 270 })).toEqual({ x: 960, y: 540 });
  });
});
