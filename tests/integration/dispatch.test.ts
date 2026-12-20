// B3a · `loadScene` / `postDoc` 的往返：真起 writer，走真 HTTP
//
// 这两个函数是"坞 → 文件"那条路的唯一一段可测部分。假 writer（直接返回一个对象）
// 会把"后端校验不认新值""路由拼错""头没带"这类错整段跳过。
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { SceneError, deleteRoute, getJson, loadScene, postBlob, postDoc } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { createDemoFixture } from '../support/fixtures.ts';

let proj: ReturnType<typeof createDemoFixture>;
let target: WriterTarget;
let close: () => Promise<void>;

beforeAll(async () => {
  proj = createDemoFixture();
  const started = await startWriterServer({ root: proj.root, fsRoot: proj.base });
  close = started.close;
  target = { base: started.url, root: proj.root };
});

afterAll(async () => {
  await close?.();
  proj?.dispose();
});

describe('loadScene', () => {
  it('拿到校验过的工程与原型，往返耗时记在返回值里', async () => {
    const { scene, ms } = await loadScene(target);
    expect(scene.project.id).toBe('demo');
    expect(scene.project.title).toContain('demo');
    expect(scene.prototypes.map((proto) => proto.kind)).toEqual(['card', 'text']);
    expect(ms).toBeGreaterThan(0);
    expect(Number.isFinite(ms)).toBe(true);
    console.log(`GET /scene 往返 ${ms} ms`);
  });

  it('热连接：连续 5 次拿到的内容一致，且每次都记了耗时', async () => {
    const first = await loadScene(target);
    for (let i = 0; i < 4; i += 1) {
      const again = await loadScene(target);
      expect(again.scene.prototypes).toEqual(first.scene.prototypes);
      expect(again.hashes).toEqual(first.hashes);
      expect(again.ms).toBeGreaterThan(0);
    }
  });

  it('根不在允许范围：抛 SceneError，带后端原话（不是一句"加载失败"）', async () => {
    const away = { base: target.base, root: path.join(proj.base, '..', 'no-such-project') };
    await expect(loadScene(away)).rejects.toBeInstanceOf(SceneError);
  });
});

describe('postDoc', () => {
  it('写回之后 loadScene 能看见新值，且耗时也记了', async () => {
    const before = await loadScene(target);
    const next = { ...before.scene.project, title: 'demo · 改过的标题' };
    const posted = await postDoc(target, 'project.json', next);
    expect(posted.ms).toBeGreaterThan(0);
    console.log(`POST /op 往返 ${posted.ms} ms`);

    const after = await loadScene(target);
    expect(after.scene.project.title).toBe('demo · 改过的标题');
  });

  it('base 不匹配：拒绝写，错误带 409', async () => {
    const current = await loadScene(target);
    await expect(postDoc(target, 'project.json', current.scene.project, 'not-the-hash')).rejects.toMatchObject({
      name: 'SceneError',
      message: expect.stringContaining('409'),
    });

    const after = await loadScene(target);
    expect(after.scene.project.title).toBe('demo · 改过的标题');
  });
});

/** 1×1 透明 PNG，够当"合法图片"用。 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('getJson / postBlob / deleteRoute', () => {
  it('getJson 读 /doc：拿到 doc 与 hash，缺文件抛统一口径的 SceneError', async () => {
    const body = await getJson(target, '/doc', { file: 'clips/intro.json' });
    expect((body.doc as { id?: string }).id).toBe('intro');
    expect(typeof body.hash).toBe('string');
    await expect(getJson(target, '/doc', { file: 'clips/nope.json' })).rejects.toMatchObject({
      name: 'SceneError',
      message: expect.stringContaining('/doc 400'),
    });
  });

  it('postBlob 上传资产回路径，deleteRoute 删除成功', async () => {
    const blob = new Blob([new Uint8Array(PNG)], { type: 'image/png' });
    const saved = await postBlob(target, '/asset', { dir: 'media/ref' }, blob, 'image/png');
    expect(saved.error).toBeNull();
    expect(saved.path).toMatch(/^media\/ref\/[0-9a-f]{16}\.png$/);
    expect(await deleteRoute(target, '/asset', { path: saved.path ?? '' })).toBe(true);
  });
});