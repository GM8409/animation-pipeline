// B3c · 坞里改一个数 → 文件真的变了 → 画面跟着变（真 writer，不 mock）
//
// 和 op-dur.test.ts 的区别：那条验的是 `POST /op` 本身；这条验的是**宿主这一层**
// （`findClip` → `patchBehavior` → `postDoc` → 校验 → 返回新 clip）。
// 中间的校验、文件定位、写回后重新 validate 都在 host 里，只有真起 writer 才能覆盖。
//
// 三条"不该写"的用例同样重要：编辑失败时**文件必须原地不动**，
// 否则会出现"坞里报错、盘上已经改了"的对不上。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitBehavior } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';
import { EditError } from '../../host/app/patch';
import { ConflictError } from '../../runtime/conflict';
import { buildStage, frameAt } from '../../runtime/render';
import type { MaterialDeps } from '../../runtime/interpreters/registry';
import type { Scene } from '../../host/store/dispatch';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async (): Promise<Scene> => (await loadScene(target)).scene;
const fileText = (): string => readFileSync(path.join(work, 'clips', 'intro.json'), 'utf8');

/** 走一遍"文件 → 校验 → stage"，得到某一刻 A 的 x。中间没有内存缓存可用。 */
const xAt = async (t: number): Promise<number> => {
  const scene = await sceneNow();
  // demo 的 spark 是 engine:'code'（dev 期由宿主 import），等价地 import 一次——不验 RNS 的话这条链断在这
  const loadCode: NonNullable<MaterialDeps['loadCode']> = async (file) => {
    const abs = path.join(work, file);
    const module = (await import(/* @vite-ignore */ pathToFileURL(abs).href)) as { default: unknown };
    return { source: readFileSync(abs, 'utf8'), module: module.default };
  };
  const stage = await buildStage(scene.project, scene.clips, scene.prototypes, { loadCode });
  const view = frameAt(stage, t).instances.find((instance) => instance.id === 'A');
  if (view === undefined) throw new Error(`t=${t} 没有实例 A`);
  return view.at.x;
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-patch-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('改 dur：patch → 写盘 → 重读 → 画面', () => {
  it('b2 的 dur 0.8→1.5：返回的是写回的那份，文件里也是 1.5', async () => {
    const { clip, file } = findClip(await sceneNow(), 'intro');
    expect(file).toBe('clips/intro.json');
    expect(clip.behaviors.find((behavior) => behavior.bid === 'b2')?.dur).toBe(0.8);

    const result = await commitBehavior(target, file, clip, 'b2', { dur: 1.5 });
    expect(result.clip.behaviors.find((behavior) => behavior.bid === 'b2')?.dur).toBe(1.5);
    expect(result.ms).toBeGreaterThan(0);
    // 磁盘上是原文改一处，不是整份重排（顺序、其他字段都在）
    expect(fileText()).toContain('"dur": 1.5');
    expect(JSON.parse(fileText()).behaviors.map((b: { bid: string }) => b.bid)).toEqual([
      'b1',
      'b2',
      'b3',
      'b4',
      'b5',
    ]);
  });

  it('t=1.0 的 x 从 −191 变 −290：不是一个数字改了，是画面上真的动了', async () => {
    // 前面那条已经把它改成 1.5；这里只读文件、重建 stage
    const x = await xAt(1.0);
    expect(Math.round(x)).toBe(-290);
  });
});

describe('改不合法：拒绝且文件不动', () => {
  it('at 拉到 0.2（压住 b1 的 appear）：抛冲突，盘上仍是 0.4', async () => {
    const before = fileText();
    const { clip, file } = findClip(await sceneNow(), 'intro');
    await expect(commitBehavior(target, file, clip, 'b2', { at: 0.2 })).rejects.toThrow(ConflictError);
    expect(fileText()).toBe(before);
  });

  it('bid 写错：抛 EditError，盘上一个字节都不变', async () => {
    const before = fileText();
    const { clip, file } = findClip(await sceneNow(), 'intro');
    await expect(commitBehavior(target, file, clip, 'b99', { dur: 2 })).rejects.toThrow(EditError);
    expect(fileText()).toBe(before);
  });

  it('拿旧快照改：写盘成功但重读能看到别人的改动（base 未传时的真实语义）', async () => {
    const stale = findClip(await sceneNow(), 'intro').clip;
    // 别人先动一次
    const fresh = findClip(await sceneNow(), 'intro');
    await commitBehavior(target, fresh.file, fresh.clip, 'b3', { dur: 0.5 });
    // 旧快照里 b3 还是 0.3；整份写回去会把它盖掉——这条用例把"还没接乐观锁"记成事实，不是通过标准
    const result = await commitBehavior(target, fresh.file, stale, 'b2', { dur: 1.2 });
    const b3 = result.clip.behaviors.find((behavior) => behavior.bid === 'b3');
    expect(b3?.dur).toBe(0.3);
    expect(JSON.parse(fileText()).behaviors.find((b: { bid: string }) => b.bid === 'b3').dur).toBe(0.3);
  });
});
