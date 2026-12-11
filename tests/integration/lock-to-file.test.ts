// B7h · base 乐观锁的前端闭环：`/scene` 给版本 → `/op` 带版本 → 别处改过就 409
//
// 后端（`writer/write.mjs` 的 `writeDoc({base})`）从 B0 起就支持这件事，缺的一直是前端：
// 没人传 base，也没有人把 `loadScene` 拿到的版本存下来。这条用例盯的就是**这条链不断**：
// 1) 读到的 hash 与磁盘字节同口径（否则永远 409，等于没锁）；
// 2) 写完回的新 hash 能当下一次的 base（否则第二次编辑必 409，等于只读）；
// 3) 中间有别人改过 → 我这次写被拒，且盘上留的是**别人**那版。
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitInstance } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';

const demoRoot = new URL('../../projects/demo/', import.meta.url);
const CLIP = 'clips/intro.json';

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const shaOf = (): string => createHash('sha256').update(readFileSync(path.join(work, CLIP))).digest('hex');
const sceneNow = async () => await loadScene(target);

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-lock-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('读到的版本就是磁盘的版本', () => {
  it('/scene 的 hashes 与磁盘字节 sha256 一致（与 writer 的 hashFile 同口径）', async () => {
    const { hashes } = await sceneNow();
    expect(hashes[CLIP]).toBe(shaOf());
    expect(hashes['project.json']).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('写完回的 hash 能接着用', () => {
  it('第一次带 base 写成功，回的新 hash 就是新文件的 sha256', async () => {
    const { scene, hashes } = await sceneNow();
    const { clip, file } = findClip(scene, 'intro');
    const result = await commitInstance(target, file, clip, ['A'], { dx: 10, dy: 0 }, hashes[file]);
    expect(result.hash).toBe(shaOf());
    expect(result.hash).not.toBe(hashes[file]);
  });

  it('拿上一次回的 hash 再写一次，仍然放行（链没断，不会变成只读）', async () => {
    const { scene, hashes } = await sceneNow();
    const { clip, file } = findClip(scene, 'intro');
    const result = await commitInstance(target, file, clip, ['A'], { dx: 10, dy: 0 }, hashes[file]);
    expect(result.hash).toBe(shaOf());
  });
});

describe('别人先改了：我这一笔被拒，盘上留别人的', () => {
  it('磁盘被改后再用旧 base 写 → 409，且文件内容不回到我手里那版', async () => {
    const { scene, hashes } = await sceneNow();
    const { clip, file } = findClip(scene, 'intro');
    // 模拟另一个客户端：绕过 /op 直接改文件
    const foreign = JSON.parse(readFileSync(path.join(work, CLIP), 'utf8')) as { duration: number };
    foreign.duration = 9.5;
    writeFileSync(path.join(work, CLIP), `${JSON.stringify(foreign, null, 2)}\n`, 'utf8');
    const foreignHash = shaOf();

    await expect(
      commitInstance(target, file, clip, ['A'], { dx: 10, dy: 0 }, hashes[file]),
    ).rejects.toMatchObject({ message: expect.stringContaining('409') });

    expect(shaOf()).toBe(foreignHash);
    expect((JSON.parse(readFileSync(path.join(work, CLIP), 'utf8')) as { duration: number }).duration).toBe(9.5);
  });

  it('重读之后再写就通了（409 不等于死锁，人工按一下刷新即可）', async () => {
    const { scene, hashes } = await sceneNow();
    const { clip, file } = findClip(scene, 'intro');
    const result = await commitInstance(target, file, clip, ['A'], { dx: 10, dy: 0 }, hashes[file]);
    expect(result.clip.duration).toBe(9.5);
    expect(result.hash).toBe(shaOf());
  });

  it('不传 base = 无条件覆盖，老调用点行为不变', async () => {
    const { scene } = await sceneNow();
    const { clip, file } = findClip(scene, 'intro');
    const result = await commitInstance(target, file, clip, ['A'], { dx: 10, dy: 0 });
    expect(result.hash).toBe(shaOf());
  });
});
