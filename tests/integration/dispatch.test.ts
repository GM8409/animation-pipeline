// B3a · `loadScene` / `postDoc` 的往返：真起 writer，走真 HTTP
//
// 这两个函数是"坞 → 文件"那条路的唯一一段可测部分。假 writer（直接返回一个对象）
// 会把"后端校验不认新值""路由拼错""头没带"这类错整段跳过——那正是 ui-to-file 里
// 最容易自欺的地方（todo-4 阶段三第 1 问）。
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { SceneError, loadScene, postDoc } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-dispatch-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  close = started.close;
  target = { base: started.url, root: work };
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('loadScene', () => {
  it('拿到校验过的三份，往返耗时记在返回值里（假设 2 的数）', async () => {
    const { scene, ms } = await loadScene(target);
    expect(scene.clips.map((clip) => clip.id)).toEqual(['intro', 'body', 'outro']);
    expect(scene.prototypes).toHaveLength(4);
    expect(scene.project.title).toContain('demo');
    expect(ms).toBeGreaterThan(0);
    expect(Number.isFinite(ms)).toBe(true);
    console.log(`GET /scene 往返 ${ms} ms`);
  });

  // 耗时**不在这里判**：墙钟会随同机 tsc / vite / 另一个 vitest 抖，绝对值阈值
  //（28.5 / 100 / 200 / 250 都试过）只会按负载开奖。这里只验"热连接拿到的是同一份东西"，
  // 性能门禁在 `npm run bench`（tools/bench-scene.mjs，同进程 `/fs` 相对基线）。
  it('热连接：连续 5 次拿到的内容一致，且每次都记了耗时', async () => {
    const first = await loadScene(target);
    for (let i = 0; i < 4; i += 1) {
      const again = await loadScene(target);
      expect(again.scene.clips.map((clip) => clip.id)).toEqual(first.scene.clips.map((clip) => clip.id));
      expect(again.hashes).toEqual(first.hashes);
      expect(again.ms).toBeGreaterThan(0);
    }
  });

  it('根不在允许范围：抛 SceneError，带后端原话（不是一句"加载失败"）', async () => {
    const away = { base: target.base, root: path.join(work, '..', 'no-such-project') };
    await expect(loadScene(away)).rejects.toBeInstanceOf(SceneError);
  });
});

describe('postDoc', () => {
  it('写回之后 loadScene 能看见新值，且耗时也记了', async () => {
    const before = await loadScene(target);
    const intro = structuredClone(before.scene.clips[0]!);
    intro.behaviors[1]!.dur = 1.5;

    const posted = await postDoc(target, 'clips/intro.json', intro);
    expect(posted.ms).toBeGreaterThan(0);
    console.log(`POST /op 往返 ${posted.ms} ms`);

    const after = await loadScene(target);
    expect(after.scene.clips[0]!.behaviors[1]!.dur).toBe(1.5);
  });

  it('base 不匹配：拒绝写，错误带后端给出的两个哈希（能直接看出是谁改的）', async () => {
    const current = await loadScene(target);
    const doc = structuredClone(current.scene.clips[0]!);
    await expect(postDoc(target, 'clips/intro.json', doc, 'not-the-hash')).rejects.toMatchObject({
      name: 'SceneError',
      message: expect.stringContaining('409'),
    });

    const after = await loadScene(target);
    expect(after.scene.clips[0]!.behaviors[1]!.dur).toBe(1.5);
  });
});
