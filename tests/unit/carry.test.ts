// 跨段承接（carry）：第 i 段的初值 = 第 i−1 段收尾那一刻。
//
// 三条口径各有一条用例，另外两条是"错的数据要出声"：
//   · 只接 `entry` 点名的 id（没点名 = 本段杀青，不是"上一段是谁就接谁"）；
//   · 本段的 `appear` 盖掉初值（重新入场）；
//   · 不接退出动画（exit.fade 未实现，段尾按"还在、还亮着"算）。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import { buildStage, frameAt } from '../../runtime/render';
import { missingCarry, seedsOf } from '../../runtime/carry';

const demo = <T>(relative: string, schema: Parameters<typeof validate<T>>[0]): T => {
  const raw = JSON.parse(readFileSync(new URL(`../../projects/demo/${relative}`, import.meta.url), 'utf8')) as unknown;
  const result = validate(schema, raw, relative);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const clipOf = (id: string, duration: number, behaviors: unknown[], entry: string[] = []): Clip => {
  const raw = {
    id,
    duration,
    entry,
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  };
  const result = validate(ClipSchema, raw, `clips/${id}.json`);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const stageOf = async (clips: readonly Clip[]) => {
  const project = demo<Project>('project.json', ProjectSchema);
  const prototypes = ['prototypes/card/proto.json', 'prototypes/text/proto.json'].map((relative) =>
    demo<Prototype>(relative, PrototypeSchema),
  );
  return await buildStage(project, clips, prototypes);
};

// A 在 c1 里从 (100,100) 走到 (300,200)，c1 长 2s → 收尾停在 (300,200)。
const walker = clipOf('c1', 2, [
  { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 100, y: 100, opacity: [0, 1] } },
  { bid: 'b2', id: 'A', action: 'move', at: 0.4, dur: 1, params: { to: { x: 300, y: 200 } } },
]);

describe('carry · 只接 entry 点名的', () => {
  it('点名了就接着上一段的末态（不是原点、不是零尺寸）', async () => {
    const stage = await stageOf([walker, clipOf('c2', 2, [], ['A'])]);
    const frame = frameAt(stage, 2);
    expect(frame.instances).toHaveLength(1);
    expect(frame.instances[0]?.at).toEqual({ x: 300, y: 200 });
    expect(frame.instances[0]?.alpha).toBe(1);
    expect(frame.instances[0]?.proto).toBe('card');
  });

  it('没点名就杀青：第二段一刻一个人都没有', async () => {
    const stage = await stageOf([walker, clipOf('c2', 2, [])]);
    expect(frameAt(stage, 2).instances).toEqual([]);
    // 上一段自己的末态仍在（carry 不改历史）
    expect(frameAt(stage, 1.999).instances).toHaveLength(1);
  });

  it('本段的 appear 盖掉初值：允许换个位置重新入场', async () => {
    const reenter = clipOf('c2', 2, [
      { bid: 'b9', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: -400, y: -300 } },
    ], ['A']);
    const stage = await stageOf([walker, reenter]);
    expect(frameAt(stage, 2).instances[0]?.at).toEqual({ x: -400, y: -300 });
  });

  it('三段：第三段接的虽是第二段的末态，但第二段没动它 → 还是原位', async () => {
    const stage = await stageOf([walker, clipOf('c2', 2, [], ['A']), clipOf('c3', 2, [], ['A'])]);
    expect(frameAt(stage, 4).instances[0]?.at).toEqual({ x: 300, y: 200 });
  });
});

describe('carry · 错的数据要出声', () => {
  it('entry 点名了但上一段收尾时不在场（名字写错）→ 求值时报错，不是静默少一个人', async () => {
    const ghost = clipOf('c2', 2, [], ['NOPE']);
    const stage = await stageOf([walker, ghost]);
    expect(() => frameAt(stage, 2)).toThrow(/entry 里，但上一段收尾时并不在场/);
  });

  it('第一段就写 entry → 没有上一段可接，直接报错', async () => {
    const stage = await stageOf([clipOf('c1', 2, [{ bid: 'b1', id: 'A', action: 'move', at: 0, dur: 1, params: { to: { x: 1, y: 1 } } }], ['A'])]);
    expect(() => frameAt(stage, 0)).toThrow(/上一段收尾时并不在场/);
  });
});

describe('carry · 纯函数与缓存', () => {
  it('index 0 与空 entry 都不查表，直接空', () => {
    const clips = [walker];
    expect(seedsOf(clips, 0).size).toBe(0);
    expect(seedsOf(clips, 5).size).toBe(0);
    expect(missingCarry(clips, 0)).toEqual([]);
  });

  it('missingCarry 报出点名了却没接住的 id', () => {
    const clips = [walker, clipOf('c2', 2, [], ['A', 'GHOST'])];
    expect(missingCarry(clips, 1)).toEqual(['GHOST']);
  });

  it('同一份 clips 反复求值结果一致（缓存不串味）', async () => {
    const stage = await stageOf([walker, clipOf('c2', 2, [], ['A'])]);
    expect(frameAt(stage, 2).instances).toEqual(frameAt(stage, 2).instances);
    expect(seedsOf(stage.clips, 1).get('A')?.at).toEqual({ x: 300, y: 200 });
  });
});