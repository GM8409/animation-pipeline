// B0b1 · 文档层三路由：GET /scene · POST /op · POST /undo（真 http，不 mock）
// 夹具由代码生成；/scene 洗牌后只读工程 + 原型，剪辑文档走 /op 单独落盘。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { createDemoFixture, emptyClip } from '../support/fixtures.ts';

let proj: ReturnType<typeof createDemoFixture>;
let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  proj = createDemoFixture();
  const started = await startWriterServer({ root: proj.root, fsRoot: proj.base });
  url = started.url;
  close = started.close;
});

afterAll(async () => {
  await close();
  proj.dispose();
});

async function scene() {
  const res = await fetch(`${url}/scene`);
  return { status: res.status, body: await res.json() };
}

async function post(route: string, body: unknown) {
  const res = await fetch(`${url}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

describe('server · GET /scene', () => {
  it('整份工程一次读完：project + prototypes', async () => {
    const { status, body } = await scene();
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.project.id).toBe('demo');
    expect(body.prototypes.map((p: { path: string }) => p.path)).toEqual([
      'prototypes/card/proto.json',
      'prototypes/text/proto.json',
    ]);
  });

  it('工程根由 X-Project-Root 决定，且必须在 fsRoot 之内', async () => {
    const inside = await fetch(`${url}/scene`, { headers: { 'x-project-root': proj.root } });
    expect(inside.status).toBe(200);

    const outside = await fetch(`${url}/scene`, {
      headers: { 'x-project-root': path.dirname(proj.base) },
    });
    expect(outside.status).toBe(400);
    const body = await outside.json();
    expect(body.errors[0].message).toContain('fs-root');
  });
});

describe('server · op 往返', () => {
  it('POST /op 改 clip → 落盘 → undo 回到改之前', async () => {
    const before = readFileSync(path.join(proj.root, 'clips/intro.json'), 'utf8');
    const clip = { ...emptyClip('intro'), duration: 2.5 };
    const written = await post('/op', { file: 'clips/intro.json', doc: clip });
    expect(written.status).toBe(200);
    expect(written.body).toMatchObject({ ok: true });
    expect(JSON.parse(readFileSync(path.join(proj.root, 'clips/intro.json'), 'utf8'))).toEqual(clip);

    const undone = await post('/undo', { file: 'clips/intro.json' });
    expect(undone.status).toBe(200);
    expect(undone.body).toEqual({ ok: true, restored: 'clips/intro.json' });
    expect(readFileSync(path.join(proj.root, 'clips/intro.json'), 'utf8')).toBe(before);
  });

  it('base 冲突回 409，并把文件路径与两个 hash 说清楚', async () => {
    const clip = emptyClip('intro');
    const conflict = await post('/op', {
      file: 'clips/intro.json',
      doc: { ...clip, duration: 3 },
      base: 'f'.repeat(64),
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.errors[0].path).toBe('clips/intro.json');
    expect(conflict.body.errors[0].message).toContain('乐观锁');
  });
});

describe('server · GET /doc（剪辑区读单份文档）', () => {
  it('读 clips/intro.json：原样给 doc + 当前 hash（给 /op 当 base）', async () => {
    const res = await fetch(`${url}/doc?file=clips/intro.json`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.doc).toEqual(emptyClip('intro'));
    expect(body.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('文件不存在 / 缺 file 都明确报错，不返回空文档冒充成功', async () => {
    const missing = await fetch(`${url}/doc?file=clips/nope.json`);
    expect(missing.status).toBe(400);
    expect((await missing.json()).errors[0].message).toContain('读不到');

    const noFile = await fetch(`${url}/doc`);
    expect(noFile.status).toBe(400);
    expect((await noFile.json()).errors[0].message).toContain('clips/');
  });
});

describe('server · 边界', () => {
  it('校验失败回 400，并带字段路径', async () => {
    const bad = await post('/op', { file: 'clips/intro.json', doc: { id: 'intro' } });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.map((e: { path: string }) => e.path)).toContain(
      'clips/intro.json → duration',
    );
  });

  it('未知路由 404：/fs 不在文档层（它在工程层，且要 path 参数）', async () => {
    const res = await fetch(`${url}/nope`);
    expect(res.status).toBe(404);
    expect((await res.json()).errors[0].message).toContain('工程层');
  });

  it('undo 不带 file 就报错（后端不记上一次写的是谁）', async () => {
    const res = await post('/undo', {});
    expect(res.status).toBe(400);
    expect(res.body.errors[0].message).toContain('A8');
  });
});