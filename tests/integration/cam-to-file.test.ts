// B4b · 拖视口 → 文件真的变了 → 世界不动、输出会变（真 writer，不 mock）
//
// todo-5 验收 1+2 的落盘版：
//   1. 同一 t，改 cam 前后 `instances[*].box` 逐个相等（世界不动）；
//   2. 同一 t，改 cam 前后 `callHash` 不同（输出会变）。
//
// 与 cam-drag.test.tsx 分工：那边验"拖出来的矩形对不对"，这里验"写下去之后画面怎么变"。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { Scene, WriterTarget } from '../../host/store/dispatch';
import type { MaterialDeps } from '../../runtime/interpreters/registry';
import { buildStage, frameAt } from '../../runtime/render';
import { camBlocksOf } from '../../runtime/channels';
import { camFileOf, commitCam } from '../../host/cam/commit';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async (): Promise<Scene> => (await loadScene(target)).scene;
const fileText = (): string => readFileSync(path.join(work, 'clips', 'intro.json'), 'utf8');

/** 文件 → 校验 → stage（demo 的 spark 是 code 原型，必须给 loadCode，这条链才不会断在加载期）。 */
const stageNow = async () => {
  const scene = await sceneNow();
  const loadCode: NonNullable<MaterialDeps['loadCode']> = async (file) => {
    const abs = path.join(work, file);
    const module = (await import(/* @vite-ignore */ pathToFileURL(abs).href)) as { default: unknown };
    return { source: readFileSync(abs, 'utf8'), module: module.default };
  };
  return await buildStage(scene.project, scene.clips, scene.prototypes, { loadCode });
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-cam-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('改取景：世界不动、输出会变', () => {
  it('at=0 的 rect 从 1920×1080 收到 960×540：文件里是 960，重读也认同', async () => {
    const { clip, file } = camFileOf(await sceneNow(), 'intro');
    const before = frameAt(await stageNow(), 0);
    expect(camBlocksOf(clip)[0]?.rect.w).toBe(1920);

    const result = await commitCam(target, file, clip, {
      kind: 'rect',
      at: 0,
      rect: { x: -480, y: -270, w: 960, h: 540 },
    });
    expect(camBlocksOf(result.clip)[0]?.rect.w).toBe(960);
    expect(result.ms).toBeGreaterThan(0);
    expect(fileText()).toContain('"w": 960');

    const after = frameAt(await stageNow(), 0);
    // 验收 1：世界不动
    expect(after.instances.map((view) => view.box)).toEqual(before.instances.map((view) => view.box));
    // 验收 2：输出会变（B4a 起 hash 吃 cam；改之前这条永远假绿）
    expect(after.callHash).not.toBe(before.callHash);
  });

  it('在 1.5s 加一个关键帧：文件里两个 key，按 at 递增', async () => {
    const { clip, file } = camFileOf(await sceneNow(), 'intro');
    await commitCam(target, file, clip, {
      kind: 'add',
      at: 1.5,
      rect: { x: -960, y: -540, w: 1920, h: 1080 },
    });
    const keys = (JSON.parse(fileText()).channels as { channel: string; blocks: { at: number }[] }[]).find(
      (channel) => channel.channel === 'cam',
    )!.blocks;
    expect(keys.map((key) => key.at)).toEqual([0, 1.5]);
  });

  it('删掉 1.5s 那个：回到一个 key', async () => {
    const { clip, file } = camFileOf(await sceneNow(), 'intro');
    const result = await commitCam(target, file, clip, { kind: 'del', at: 1.5 });
    expect(camBlocksOf(result.clip).map((key) => key.at)).toEqual([0]);
  });
});

describe('改不合法：拒绝且文件不动', () => {
  it('at=9s 不存在：抛错，盘上一个字节都不变', async () => {
    const before = fileText();
    const { clip, file } = camFileOf(await sceneNow(), 'intro');
    await expect(
      commitCam(target, file, clip, { kind: 'rect', at: 9, rect: { x: 0, y: 0, w: 10, h: 10 } }),
    ).rejects.toThrow(/9s 没有取景关键帧/);
    expect(fileText()).toBe(before);
  });

  it('零宽：抛错，盘上一个字节都不变', async () => {
    const before = fileText();
    const { clip, file } = camFileOf(await sceneNow(), 'intro');
    await expect(
      commitCam(target, file, clip, { kind: 'rect', at: 0, rect: { x: 0, y: 0, w: 0, h: 540 } }),
    ).rejects.toThrow(/宽高必须为正/);
    expect(fileText()).toBe(before);
  });
});
