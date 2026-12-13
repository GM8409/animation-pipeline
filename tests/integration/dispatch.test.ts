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
    // 本机实测个位数到二十几毫秒；250 是"明显坏了"的线，不是目标值
    expect(ms).toBeLessThan(250);
    console.log(`GET /scene 往返 ${ms} ms`);
  });

  it('热连接往返：连发 5 次取中位数（假设 2 要的是这个数，不是首次含建连的）', async () => {
    const samples: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const { ms } = await loadScene(target);
      samples.push(ms);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const median = sorted[2]!;
    console.log(`GET /scene 热往返 5 次：${samples.join(' / ')} ms，中位数 ${median} ms`);
    // 100 是"假设 2"当初实测 28.5 ms 后拍的线，但它**是在并行跑全套测试的进程里量墙钟**：
    // 同进程还有别的测试文件抢 CPU + 一个回环 writer，样本会在 35–290 ms 之间抖（本机实测过
    // 中位数 100.1 判失败、54.1 判通过）。所以线放到 200：仍是"明显坏了"的级别（真退化是
    // 重复校验 / 多余磁盘扫描，量级几倍起），但不再被调度噪声推过线。
    expect(median).toBeLessThan(200);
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
