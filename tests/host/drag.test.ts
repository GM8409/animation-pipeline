// B6b · 拖动：像素 → 世界 → 一条命令
//
// 这里只测纯函数（口径在 R10 / R11：语义用 id，指针才动真鼠标）。
// "拖一次 = 一次 `/op`"由 `tests/integration/drag-flow.test.tsx` 用真壳验。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { buildStage } from '../../runtime/render';
import { dragPx, dragStart, dragTo, isDrag, worldDeltaOf } from '../../host/app/canvas/drag';
import { shiftInstances } from '../../host/app/patch';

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

const clipOf = (behaviors: unknown[]): Clip => ({
  id: 'c1',
  duration: 3,
  entry: [],
  exit: { kind: 'fade', dur: 0.3 },
  channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
  behaviors,
}) as unknown as Clip;

const birth = (id: string) => ({
  bid: 'b1',
  id,
  action: 'appear',
  at: 0,
  dur: 0.4,
  params: { proto: 'card', x: -360, y: -100, w: 320, h: 200 },
});

const moveTo = (id: string, to: unknown) => ({
  bid: 'b2',
  id,
  action: 'move',
  at: 0.4,
  dur: 0.8,
  params: { to, ease: 'inOut' },
});

describe('拖动状态', () => {
  it('从按下到松开是一条直线：像素位移取差值，起拖时是 0', () => {
    const start = dragStart(['A'], { x: 800, y: 500 });
    expect(dragPx(start)).toEqual({ x: 0, y: 0 });
    expect(isDrag(start)).toBe(false);
    const moved = dragTo(start, { x: 860, y: 470 });
    expect(dragPx(moved)).toEqual({ x: 60, y: -30 });
    expect(isDrag(moved)).toBe(true);
  });

  it('2px 以内算点击，不算拖动（与"原地按一下=选中"同义）', () => {
    const start = dragStart(['A'], { x: 800, y: 500 });
    expect(isDrag(dragTo(start, { x: 801, y: 501 }))).toBe(false);
    expect(isDrag(dragTo(start, { x: 803, y: 500 }))).toBe(true);
  });

  it('ids 是起拖时的快照：之后改数组不影响这一拖', () => {
    const ids = ['A'];
    const drag = dragStart(ids, { x: 0, y: 0 });
    ids.push('B');
    expect(drag.ids).toEqual(['A']);
  });
});

describe('像素 → 世界', () => {
  it('1:1 取景下像素就是世界单位（demo 的 cam 是 1920×1080 对 1920×1080）', async () => {
    const stage = await stageOf();
    expect(worldDeltaOf(stage, 1, { x: 100, y: -40 })).toEqual({ dx: 100, dy: -40 });
  });

  it('任意时刻都一样：t=2.6 也在同一段 cam 里（多关键帧取景还没进 B4 之外）', async () => {
    const stage = await stageOf();
    expect(worldDeltaOf(stage, 2.6, { x: 100, y: 60 })).toEqual({ dx: 100, dy: 60 });
  });

  it('返回的是 dx/dy 增量，不是 {x,y}：形状写错时 patch 会读到 undefined 并写出 null', async () => {
    const stage = await stageOf();
    const delta = worldDeltaOf(stage, 1, { x: 1, y: 1 });
    expect(Object.keys(delta).sort()).toEqual(['dx', 'dy']);
  });
});

describe('shiftInstances：拖实例 = 整条轨迹一起挪', () => {
  it('appear 的出生位置与 move 的落脚点都加同一个位移', () => {
    const clip = clipOf([birth('A'), moveTo('A', { x: -160, y: -100 })]);
    const next = shiftInstances(clip, ['A'], { dx: 40, dy: 20 });
    const [a, m] = next.behaviors;
    expect((a!.params as { x: number; y: number }).x).toBe(-320);
    expect((a!.params as { x: number; y: number }).y).toBe(-80);
    expect((m!.params as { to: { x: number; y: number } }).to).toEqual({ x: -120, y: -80 });
  });

  it('落点形式的 to 叠在 dx/dy 上：按 C4 排的构图改工程落点后仍然跟着走', () => {
    const clip = clipOf([birth('A'), moveTo('A', { mark: 'C4', dx: 10, dy: -5 })]);
    const next = shiftInstances(clip, ['A'], { dx: 40, dy: 20 });
    expect((next.behaviors[1]!.params as { to: unknown }).to).toEqual({ mark: 'C4', dx: 50, dy: 15 });
  });

  it('只动被拖的实例，别的实例一个字节都不改', () => {
    const clip = clipOf([birth('A'), birth('B'), moveTo('B', { x: 0, y: 0 })]);
    const next = shiftInstances(clip, ['A'], { dx: 10, dy: 10 });
    expect(next.behaviors[1]).toBe(clip.behaviors[1]);
    expect(next.behaviors[2]).toBe(clip.behaviors[2]);
    expect(next.behaviors[0]).not.toBe(clip.behaviors[0]);
  });

  it('0 位移、空选中、没有 appear 的 id 都直接报错（静默写盘最难查）', () => {
    const clip = clipOf([birth('A')]);
    expect(() => shiftInstances(clip, ['A'], { dx: 0, dy: 0 })).toThrow(/位移是 0/);
    expect(() => shiftInstances(clip, [], { dx: 1, dy: 0 })).toThrow(/没有选中/);
    expect(() => shiftInstances(clip, ['Z'], { dx: 1, dy: 0 })).toThrow(/找不到可平移的实例/);
  });
});
