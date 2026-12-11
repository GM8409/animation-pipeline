// B5b · 三段连放：intro(fade) → body(cut) → outro(cut)
//
// 缝的口径（todo-6 验收 5）：
//   · cut   → 上段末帧与下段首帧的**实例盒子逐个相等**（手写的坐标必须真的接上）；
//   · fade  → 比 alpha 两端：上段末 alpha 到 1，下段首 alpha 从 0 起（两端互补才叫"淡"）。
// 这里断言的是**数据契约**，不是渲染混合：`render` 不实现 exit 的淡出，只保证两个端点接得上。
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import { buildStage, clipAt, frameAt } from '../../runtime/render';
import type { MaterialDeps } from '../../runtime/interpreters/registry';

/** demo 的 spark 是 engine:'code'：dev 期由宿主 import，等价地 import 一次。 */
const loadCode: NonNullable<MaterialDeps['loadCode']> = async (file) => {
  const url = new URL(`../../projects/demo/${file}`, import.meta.url);
  const module = (await import(/* @vite-ignore */ url.href)) as {
    default: unknown;
  };
  return { source: readFileSync(url, 'utf8'), module: module.default };
};

const load = <T>(relative: string, schema: Parameters<typeof validate<T>>[0]): T => {
  const raw = JSON.parse(
    readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8'),
  ) as unknown;
  const result = validate(schema, raw, relative);
  if (!result.ok) throw new Error(`${relative}: ${JSON.stringify(result.errors)}`);
  return result.data;
};

const CLIPS = ['clips/intro.json', 'clips/body.json', 'clips/outro.json'];
const PROTOS = [
  'prototypes/card/proto.json',
  'prototypes/text/proto.json',
  'prototypes/spark/proto.json',
  'prototypes/badge/proto.json',
];

const stageOf = async () => {
  const project = load<Project>('project.json', ProjectSchema);
  const clips = CLIPS.map((relative) => load<Clip>(relative, ClipSchema));
  const prototypes = PROTOS.map((relative) => load<Prototype>(relative, PrototypeSchema));
  return await buildStage(project, clips, prototypes, { loadCode });
};

const viewOf = (stage: Awaited<ReturnType<typeof stageOf>>, t: number, id: string) => {
  const view = frameAt(stage, t).instances.find((instance) => instance.id === id);
  if (!view) throw new Error(`t=${t} 没有实例 ${id}`);
  return view;
};

describe('连放：按 project.clips 的顺序铺时间轴', () => {
  it('三段各就各位：0.5 在 intro、3.5 在 body、6.5 在 outro', async () => {
    const stage = await stageOf();
    expect(clipAt(stage, 0.5).clip.id).toBe('intro');
    expect(clipAt(stage, 3.5).clip.id).toBe('body');
    expect(clipAt(stage, 6.5).clip.id).toBe('outro');
  });

  it('边界归属下一段：t=3 已进 body 的 local 0，t=6 已进 outro 的 local 0', async () => {
    const stage = await stageOf();
    expect(clipAt(stage, 3)).toMatchObject({ local: 0 });
    expect(clipAt(stage, 3).clip.id).toBe('body');
    expect(clipAt(stage, 6).clip.id).toBe('outro');
    expect(clipAt(stage, 6).local).toBe(0);
  });

  it('段与段之间不延续实例：outro 首帧只有 A，body 的 S/B 没有跟过来', async () => {
    const stage = await stageOf();
    const ids = frameAt(stage, 6).instances.map((view) => view.id);
    expect(ids).toEqual(['A']);
  });
});

describe('cut 缝：上段末帧与下段首帧盒子逐个相等', () => {
  it('body → outro（A 手写同坐标，两端盒子 deep equal）', async () => {
    const stage = await stageOf();
    const last = viewOf(stage, 6 - 1e-6, 'A');
    const first = viewOf(stage, 6, 'A');
    expect(first.box).toEqual(last.box);
    expect(first.box).toEqual({ x: -160, y: -100, w: 320, h: 200 });
  });

  it('cut 只接盒子，不接 alpha：body 末 alpha=1，outro 首 alpha=0（appear 从 0 起）', async () => {
    const stage = await stageOf();
    expect(viewOf(stage, 6 - 1e-6, 'A').alpha).toBe(1);
    expect(viewOf(stage, 6, 'A').alpha).toBe(0);
  });
});

describe('fade 缝：intro → body 的 alpha 两端', () => {
  it('上段末 alpha=1，下段首 alpha=0，下段 appear 结束时回到 1', async () => {
    const stage = await stageOf();
    expect(clipAt(stage, 3 - 1e-6).clip.id).toBe('intro');
    expect(viewOf(stage, 3 - 1e-6, 'A').alpha).toBe(1);
    expect(viewOf(stage, 3, 'A').alpha).toBe(0);
    expect(viewOf(stage, 3.4, 'A').alpha).toBe(1);
  });

  it('intro 的 exit 是 fade 0.3，body/outro 是 cut（数据事实，防改）', async () => {
    const stage = await stageOf();
    expect(stage.clips.map((clip) => clip.exit.kind)).toEqual(['fade', 'cut', 'cut']);
  });
});

describe('七动词在三段里各出现 ≥1 次', () => {
  it('appear/move/morph/type/emphasize/derive/point 全覆盖', async () => {
    const stage = await stageOf();
    const actions = new Set(
      stage.clips.flatMap((clip) => clip.behaviors.map((behavior) => behavior.action)),
    );
    const verbs = ['appear', 'move', 'morph', 'type', 'emphasize', 'derive', 'point'] as const;
    expect(verbs.filter((verb) => !actions.has(verb))).toEqual([]);
  });

  it('每段 bid 唯一', async () => {
    const stage = await stageOf();
    for (const clip of stage.clips) {
      const bids = clip.behaviors.map((behavior) => behavior.bid);
      expect(new Set(bids).size).toBe(bids.length);
    }
  });
});
