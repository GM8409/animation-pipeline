// B6c · 造 / 删实例：真 writer、真磁盘、真重读
//
// 验收的是"文件是唯一真源"：新增之后重开还在（不靠内存补），删除之后它的每一条行为都没了。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { Scene, WriterTarget } from '../../host/store/dispatch';
import { commitCreate, commitRemove } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';
import { EditError } from '../../host/app/patch';
import { buildStage, frameAt } from '../../runtime/render';
import type { MaterialDeps } from '../../runtime/interpreters/registry';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async (): Promise<Scene> => (await loadScene(target)).scene;
const clipText = (): string => readFileSync(path.join(work, 'clips', 'intro.json'), 'utf8');

const idsAt = async (t: number): Promise<string[]> => {
  const scene = await sceneNow();
  // demo 的 spark 是 engine:'code'：加载器由宿主给（产物期会内联，这里按 dev 的 import 走）
  const loadCode: NonNullable<MaterialDeps['loadCode']> = async (file) => {
    const abs = path.join(work, file);
    const module = (await import(/* @vite-ignore */ pathToFileURL(abs).href)) as { default: unknown };
    return { source: readFileSync(abs, 'utf8'), module: module.default };
  };
  const stage = await buildStage(scene.project, scene.clips, scene.prototypes, { loadCode });
  return frameAt(stage, t).instances.map((view) => view.id);
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-create-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('造一个实例', () => {
  it('落一条 appear：文件多一条，id 是 proto 名', async () => {
    const { clip, file } = findClip(await sceneNow(), 'intro');
    const result = await commitCreate(target, file, clip, { id: 'card', proto: 'card', x: 0, y: 0, at: 1 });
    expect(result.clip.behaviors).toHaveLength(clip.behaviors.length + 1);
    const added = result.clip.behaviors.at(-1)!;
    expect(added.id).toBe('card');
    expect(added.action).toBe('appear');
    expect(JSON.parse(clipText()).behaviors).toHaveLength(6);
  });

  it('重开还在，而且画面上真的多了一个实例（t=1 时它已经入场）', async () => {
    const ids = await idsAt(1);
    expect(ids).toContain('card');
  });
});

describe('删一个实例', () => {
  it('A 的两条行为一起消失，别的实例不动', async () => {
    const { clip, file } = findClip(await sceneNow(), 'intro');
    const result = await commitRemove(target, file, clip, 'A');
    expect(result.clip.behaviors.some((behavior) => behavior.id === 'A')).toBe(false);
    expect(result.clip.behaviors.some((behavior) => behavior.id === 'T:line1')).toBe(true);
    // 刚造的 card 也不会被牵连
    expect(result.clip.behaviors.some((behavior) => behavior.id === 'card')).toBe(true);
  });

  it('重开之后 A 真的不在了', async () => {
    const ids = await idsAt(1);
    expect(ids).not.toContain('A');
    expect(ids).toContain('card');
  });

  it('删一个不存在的实例：抛错，盘上不动', async () => {
    const before = clipText();
    const { clip, file } = findClip(await sceneNow(), 'intro');
    await expect(commitRemove(target, file, clip, 'Z')).rejects.toThrow(EditError);
    expect(clipText()).toBe(before);
  });
});
