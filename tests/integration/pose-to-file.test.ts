// B7e · 拖一次骨 → 文件里真的多/改了一块姿态 → 重读后画面按新角度画
//
// 构型同 `drag-to-file.test.ts`（真 writer、真磁盘、真重读），差别在改什么：
// 那边挪实例，这边写 `pose:<骨>` 的 `deg`。盯两件事：
//   1. 没有块时新增一块（bid 顺延），有块覆盖当前时刻时改那一块；
//   2. 重读之后的骨链角度真的变了——不是只有 JSON 里多了个数字。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { Scene, WriterTarget } from '../../host/store/dispatch';
import { commitPose } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';
import { buildStage, frameAt } from '../../runtime/render';
import { boneSticksOf } from '../../runtime/bones';
import type { MaterialDeps } from '../../runtime/interpreters/registry';

const demoTarget = new URL('../../projects/bones/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async (): Promise<Scene> => (await loadScene(target)).scene;
const fileText = (): string => readFileSync(path.join(work, 'clips', 'pose.json'), 'utf8');

/** 文件 → stage → 某时刻 fore 骨的端点（**相对实例原点**，不含 at 偏移），便于直接对算术。 */
const foreEnd = async (t: number): Promise<{ x: number; y: number }> => {
  const scene = await sceneNow();
  const loadCode: NonNullable<MaterialDeps['loadCode']> = async (file) => {
    const abs = path.join(work, file);
    const module = (await import(/* @vite-ignore */ pathToFileURL(abs).href)) as { default: unknown };
    return { source: readFileSync(abs, 'utf8'), module: module.default };
  };
  const stage = await buildStage(scene.project, scene.clips, scene.prototypes, { loadCode });
  const frame = frameAt(stage, t, { edit: true });
  const view = frame.instances.find((instance) => instance.id === 'A');
  if (view === undefined) throw new Error(`t=${t} 没有实例 A`);
  const proto = stage.prototypes.find((item) => item.kind === view.proto);
  if (proto === undefined) throw new Error('没有 arm 原型');
  const fore = boneSticksOf(proto, view.structure).find((stick) => stick.id === 'fore');
  if (fore === undefined) throw new Error('没有 fore 骨');
  return { x: fore.x2, y: fore.y2 };
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-pose-'));
  cpSync(demoTarget, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('拖骨：首次写姿态 = 新增一块', () => {
  it('在 t=1.0 没有覆盖块 → 加一条 pose:fore（bid b3），盘上能读到', async () => {
    const { clip, file } = findClip(await sceneNow(), 'pose');
    // 段里已有的 b2 是 0.6-1.4 覆盖 1.0：先验证这一点，再在 2.0 拖
    expect(clip.behaviors.find((behavior) => behavior.bid === 'b2')?.dur).toBe(0.8);

    const result = await commitPose(target, file, clip, { instance: 'A', bone: 'fore', deg: 20, at: 2.0 });
    const added = result.clip.behaviors.find((behavior) => behavior.bid === 'b3');
    expect(added?.action).toBe('pose:fore');
    expect(added?.at).toBe(2.0);
    expect(added?.params).toEqual({ deg: 20 });
    expect(result.ms).toBeGreaterThan(0);
  });

  it('重读后 t=2.0 的 fore 真的转向 20°（不是只有 JSON 变了）', async () => {
    const end = await foreEnd(2.0);
    const rad = (20 * Math.PI) / 180;
    // 关节在 (120,0)，fore 长 100
    expect(Math.round(end.x)).toBe(Math.round(120 + 100 * Math.cos(rad)));
    expect(Math.round(end.y)).toBe(Math.round(100 * Math.sin(rad)));
  });
  it('磁盘上多了一行 b3，原有的两条未被动', () => {
    const raw = JSON.parse(fileText()) as { behaviors: { bid: string }[] };
    expect(raw.behaviors.map((behavior) => behavior.bid)).toEqual(['b1', 'b2', 'b3']);
  });
});

describe('拖骨：覆盖当前时刻 = 改那块，不长块', () => {
  it('在 t=1.0（b2 覆盖）再拖 → 只改 b2 的 deg，条数不变', async () => {
    const { clip, file } = findClip(await sceneNow(), 'pose');
    const result = await commitPose(target, file, clip, { instance: 'A', bone: 'fore', deg: -60, at: 1.0 });
    expect(result.clip.behaviors).toHaveLength(3);
    expect(result.clip.behaviors.find((behavior) => behavior.bid === 'b2')?.params).toEqual({ deg: -60 });
  });

  it('t=1.0 的 fore 现在按 -60° 画', async () => {
    const end = await foreEnd(1.0);
    const rad = (-60 * Math.PI) / 180;
    expect(Math.round(end.y)).toBe(Math.round(100 * Math.sin(rad)));
  });
});
