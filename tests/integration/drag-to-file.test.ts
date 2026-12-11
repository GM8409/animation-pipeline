// B6b · 拖一下 → 文件真的挪了 → 画面跟着挪；拖成 0 → 一个字节都不写
//
// 构型与 `patch-to-file.test.ts` 相同（真 writer、真磁盘、真重读），差别只在"改什么"：
// 那边是一条行为的 at/dur，这边是整个实例的轨迹。
//
// 这条用例盯的是 todo-7 风险 1 的落点：**拖实例 = 平移 appear 与所有 move.to**，
// 不新增行为块（时间轴上不多一个条目，撤销一次就回到拖之前）。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { Scene, WriterTarget } from '../../host/store/dispatch';
import { commitInstance } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';
import { EditError } from '../../host/app/patch';
import { buildStage, frameAt } from '../../runtime/render';
import type { MaterialDeps } from '../../runtime/interpreters/registry';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async (): Promise<Scene> => (await loadScene(target)).scene;
const fileText = (): string => readFileSync(path.join(work, 'clips', 'intro.json'), 'utf8');

/** 文件 → 校验 → stage，拿某一刻 A 的世界坐标。中间没有内存缓存。 */
const atOf = async (t: number): Promise<{ x: number; y: number }> => {
  const scene = await sceneNow();
  const loadCode: NonNullable<MaterialDeps['loadCode']> = async (file) => {
    const abs = path.join(work, file);
    const module = (await import(/* @vite-ignore */ pathToFileURL(abs).href)) as { default: unknown };
    return { source: readFileSync(abs, 'utf8'), module: module.default };
  };
  const stage = await buildStage(scene.project, scene.clips, scene.prototypes, { loadCode });
  const view = frameAt(stage, t).instances.find((instance) => instance.id === 'A');
  if (view === undefined) throw new Error(`t=${t} 没有实例 A`);
  return { x: view.at.x, y: view.at.y };
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-drag-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('拖 A 一个位移：出生点与落脚点一起挪', () => {
  it('一次 commitInstance 把 appear 与 move.to 都加上 (100, 50)', async () => {
    const { clip, file } = findClip(await sceneNow(), 'intro');
    expect(file).toBe('clips/intro.json');
    const born = clip.behaviors.find((behavior) => behavior.bid === 'b1')?.params as { x: number; y: number };
    expect(born).toMatchObject({ x: -360, y: -100 });

    const result = await commitInstance(target, file, clip, ['A'], { dx: 100, dy: 50 });
    const b1 = result.clip.behaviors.find((behavior) => behavior.bid === 'b1')?.params as { x: number; y: number };
    const b2 = result.clip.behaviors.find((behavior) => behavior.bid === 'b2')?.params as {
      to: { x: number; y: number };
    };
    expect(b1).toMatchObject({ x: -260, y: -50 });
    expect(b2.to).toEqual({ x: -60, y: -50 });
    expect(result.ms).toBeGreaterThan(0);
    // 时间轴不长块：还是 5 条行为，一条不多
    expect(result.clip.behaviors).toHaveLength(5);
  });

  it('磁盘上是这两处改了，别的块与顺序都没动', async () => {
    const raw = JSON.parse(fileText()) as { behaviors: { bid: string }[] };
    expect(raw.behaviors.map((behavior) => behavior.bid)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5']);
    expect(fileText()).toContain('"x": -260');
  });

  it('重读之后 t=1.0 的 A 真的往右下走了 100 / 50（不是只有 JSON 变了）', async () => {
    const at = await atOf(1.0);
    // -191 是 demo 在 t=1.0 的原始 x（patch-to-file 那条用例记过同一个数）
    expect(Math.round(at.x)).toBe(-91);
    expect(Math.round(at.y)).toBe(-50);
  });
});

describe('拖不合法：拒绝且文件原地不动', () => {
  it('0 位移：抛 EditError，盘上一个字节都不变', async () => {
    const before = fileText();
    const { clip, file } = findClip(await sceneNow(), 'intro');
    await expect(commitInstance(target, file, clip, ['A'], { dx: 0, dy: 0 })).rejects.toThrow(EditError);
    expect(fileText()).toBe(before);
  });

  it('拖一个不存在的实例：抛 EditError，盘上不动', async () => {
    const before = fileText();
    const { clip, file } = findClip(await sceneNow(), 'intro');
    await expect(commitInstance(target, file, clip, ['Z'], { dx: 10, dy: 0 })).rejects.toThrow(EditError);
    expect(fileText()).toBe(before);
  });
});
