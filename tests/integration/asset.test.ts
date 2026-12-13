// M3-09 资产路由（参考图）：POST /asset 落 `media/ref/<hash>.<ext>`、GET 原样回、DELETE 移除。
//
// 这里只测 writer 的边界，不测绘画台的坞：目录白名单（必须 `media/`）、类型白名单、
// 同图同 hash（重复上传不涨文件数）、读不到 / 越界都报 400 而不是 500。
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';

/** 1×1 透明 PNG（67 字节），够当"合法图片"用。 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let work: string;
let base = '';
let close: () => Promise<void>;

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-asset-'));
  const started = await startWriterServer({ root: work, fsRoot: work });
  base = started.url;
  close = started.close;
});

afterAll(async () => {
  await close();
  rmSync(work, { recursive: true, force: true });
});

const post = (bytes: Buffer, type: string, dir = 'media/ref'): Promise<Response> =>
  fetch(`${base}/asset?dir=${encodeURIComponent(dir)}`, {
    method: 'POST',
    headers: { 'content-type': type, 'x-project-root': work },
    body: new Uint8Array(bytes),
  });

describe('参考图资产路由', () => {
  it('上传到 media/ref/<hash>.png，重复上传同一张不新增文件', async () => {
    const first = await post(PNG, 'image/png');
    expect(first.status).toBe(200);
    const body = (await first.json()) as { path: string };
    expect(body.path).toMatch(/^media\/ref\/[0-9a-f]{16}\.png$/);
    expect(existsSync(path.join(work, body.path))).toBe(true);

    const second = await post(PNG, 'image/png');
    expect(((await second.json()) as { path: string }).path).toBe(body.path);
    expect(readdirSync(path.join(work, 'media', 'ref')).length).toBe(1);
  });

  it('GET 原样回字节与类型；读完再 DELETE 就没了', async () => {
    const saved = (await (await post(PNG, 'image/png')).json()) as { path: string };
    const got = await fetch(`${base}/asset?path=${encodeURIComponent(saved.path)}`, { headers: { 'x-project-root': work } });
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await got.arrayBuffer()).equals(PNG)).toBe(true);

    const del = await fetch(`${base}/asset?path=${encodeURIComponent(saved.path)}`, { method: 'DELETE', headers: { 'x-project-root': work } });
    expect(del.status).toBe(200);
    expect(existsSync(path.join(work, saved.path))).toBe(false);
    const gone = await fetch(`${base}/asset?path=${encodeURIComponent(saved.path)}`, { headers: { 'x-project-root': work } });
    expect(gone.status).toBe(400);
  });

  it('目录不在 media/ 下 / 类型不认 / 空文件都拒绝', async () => {
    expect((await post(PNG, 'image/png', 'clips')).status).toBe(400);
    expect((await post(PNG, 'text/plain')).status).toBe(400);
    expect((await post(Buffer.alloc(0), 'image/png')).status).toBe(400);
  });

  it('读 media/ 外的路径被拒（不能当任意文件读的口子）', async () => {
    const res = await fetch(`${base}/asset?path=${encodeURIComponent('project.json')}`, { headers: { 'x-project-root': work } });
    expect(res.status).toBe(400);
  });
});
