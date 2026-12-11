// B0b1 · 文档层三路由：GET /scene · POST /op · POST /undo（真 http，不 mock）
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { copyDemo } from './fixture';

let proj: ReturnType<typeof copyDemo>;
let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  proj = copyDemo();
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
  it('整份工程一次读完：project + clips + prototypes', async () => {
    const { status, body } = await scene();
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.project.id).toBe('demo');
    expect(body.clips.map((clip: { id: string }) => clip.id)).toEqual(['intro', 'body', 'outro']);
    expect(body.prototypes.map((p: { path: string }) => p.path)).toEqual([
      'prototypes/card/proto.json',
      'prototypes/text/proto.json',
      'prototypes/spark/proto.json',
      'prototypes/badge/proto.json',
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
  it('GET → 改一个字段 → POST /op → GET，deep equal；undo 后回到改之前', async () => {
    const before = (await scene()).body;
    const clip = structuredClone(before.clips[0]);
    clip.duration = 2.5;

    const written = await post('/op', { file: 'clips/intro.json', doc: clip });
    expect(written.status).toBe(200);
    expect(written.body).toMatchObject({ ok: true });

    const after = (await scene()).body;
    expect(after.clips[0]).toEqual(clip);

    const undone = await post('/undo', { file: 'clips/intro.json' });
    expect(undone.status).toBe(200);
    expect(undone.body).toEqual({ ok: true, restored: 'clips/intro.json' });

    expect((await scene()).body).toEqual(before);
  });

  it('base 冲突回 409，并把文件路径与两个 hash 说清楚', async () => {
    const before = (await scene()).body;
    const clip = structuredClone(before.clips[0]);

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
