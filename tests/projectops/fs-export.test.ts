// B0b2 · GET /fs 与 POST /export：只列目录、只写空目录、假绿不许过
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listDir } from '../../writer/fslist.mjs';
import { exportFilm } from '../../writer/projectops.mjs';
import { startWriterServer } from '../../writer/server.mjs';
import { copyDemo } from '../writer/fixture';

const base = mkdtempSync(path.join(tmpdir(), 'anim-fs-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('GET /fs · 只列目录名', () => {
  beforeAll(() => {
    mkdirSync(path.join(base, 'a-project'));
    writeFileSync(path.join(base, 'a-project', 'project.json'), '{}', 'utf8');
    mkdirSync(path.join(base, 'b-empty'));
    writeFileSync(path.join(base, 'loose.txt'), 'x', 'utf8');
  });

  it('列子目录 + 有没有 project.json，不带文件、不带内容', async () => {
    const listing = await listDir(base, base);
    expect(listing.entries).toEqual([
      { name: 'a-project', hasProject: true },
      { name: 'b-empty', hasProject: false },
    ]);
    // 文件不出现，且每个 entry 只有两个键（不返回大小、mtime、内容）
    expect(listing.entries.map((entry) => Object.keys(entry).sort())).toEqual([
      ['hasProject', 'name'],
      ['hasProject', 'name'],
    ]);
    expect(listing.isProject).toBe(false);
    expect(listing.canInit).toBe(false);
  });

  it('出 fs-root 直接拒，不返回任何列表', async () => {
    await expect(listDir(path.dirname(base), base)).rejects.toMatchObject({ name: 'PathError' });
  });

  it('GET /fs 的 path 走 query，缺省是 fs-root', async () => {
    const started = await startWriterServer({ fsRoot: base });
    try {
      const rootListing = await (await fetch(`${started.url}/fs`)).json();
      expect(rootListing.path).toBe(base);

      const scoped = await fetch(`${started.url}/fs?path=${encodeURIComponent(path.join(base, 'a-project'))}`);
      expect(scoped.status).toBe(200);
      expect((await scoped.json()).isProject).toBe(true);

      const outside = await fetch(`${started.url}/fs?path=${encodeURIComponent(path.dirname(base))}`);
      expect(outside.status).toBe(400);
    } finally {
      await started.close();
    }
  });
});

describe('POST /export · 另存整份工程', () => {
  it('拷到空目录，.bak 不带过去；目标非空则拒', async () => {
    const proj = copyDemo();
    try {
      // 造一个 .bak，证明它不会被"另存"带走
      writeFileSync(path.join(proj.root, 'clips', 'intro.json.bak'), '{"old":true}\n', 'utf8');

      const out = path.join(proj.base, 'saved');
      const result = await exportFilm(proj.root, { mode: 'project', out }, { fsRoot: proj.base });
      expect(result).toMatchObject({ ok: true, mode: 'project', out });
      expect(existsSync(path.join(out, 'project.json'))).toBe(true);
      expect(existsSync(path.join(out, 'clips', 'intro.json'))).toBe(true);
      expect(readdirSync(path.join(out, 'clips')).filter((name) => name.endsWith('.bak'))).toEqual([]);

      await expect(
        exportFilm(proj.root, { mode: 'project', out }, { fsRoot: proj.base }),
      ).rejects.toMatchObject({ status: 409 });
    } finally {
      proj.dispose();
    }
  });

  it('另存到工程自己的子目录 → 拒（会无限递归）', async () => {
    const proj = copyDemo();
    try {
      await expect(
        exportFilm(proj.root, { mode: 'project', out: path.join(proj.root, 'copy') }, { fsRoot: proj.base }),
      ).rejects.toMatchObject({ name: 'ProjectOpError' });
      expect(existsSync(path.join(proj.root, 'copy'))).toBe(false);
    } finally {
      proj.dispose();
    }
  });
});

describe('POST /export · 编译（B5c 起真出产物）', () => {
  it('正例：出 dist/index.html + film.js，内联数据、零 fetch', async () => {
    const proj = copyDemo();
    try {
      const result = await exportFilm(proj.root, { mode: 'film' }, { fsRoot: proj.base });
      expect(result.ok).toBe(true);
      const html = readFileSync(path.join(proj.root, 'dist', 'index.html'), 'utf8');
      expect(html).toContain('window.__FILM__');
      expect(html).toContain('<script src="./film.js"></script>');
      expect(html.includes('fetch(')).toBe(false);
      expect(existsSync(path.join(proj.root, 'dist', 'film.js'))).toBe(true);
      expect(existsSync(path.join(proj.root, 'dist', 'media'))).toBe(true);
      // 导出不进 op：工程里不会多出 .bak
      expect(
        readdirSync(path.join(proj.root, 'clips')).filter((name) => name.endsWith('.bak')),
      ).toEqual([]);
    } finally {
      proj.dispose();
    }
  }, 120000);

  it('负例：缺 code.js 时编译失败要 500，不许"退出 0 就算成功"', async () => {
    const proj = copyDemo();
    try {
      rmSync(path.join(proj.root, 'prototypes', 'spark', 'code.js'));
      await expect(
        exportFilm(proj.root, { mode: 'film' }, { fsRoot: proj.base }),
      ).rejects.toMatchObject({
        status: 500,
        issues: [expect.objectContaining({ path: '(export)', message: expect.stringContaining('code.js') })],
      });
    } finally {
      proj.dispose();
    }
  }, 120000);

  it('mode 拼错 → 400，而不是默默按 film 跑', async () => {
    const proj = copyDemo();
    try {
      await expect(
        exportFilm(proj.root, { mode: 'zip' as never }, { fsRoot: proj.base }),
      ).rejects.toMatchObject({ status: 400 });
    } finally {
      proj.dispose();
    }
  });
});

describe('两层不混', () => {
  it('工程层三条路由都没进 undo：/export 之后工程内没有 .bak', async () => {
    const proj = copyDemo();
    const started = await startWriterServer({ root: proj.root, fsRoot: proj.base });
    try {
      const res = await fetch(`${started.url}/export`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'project', out: path.join(proj.base, 'later') }),
      });
      expect(res.status).toBe(200);
      const baks = readdirSync(path.join(proj.root, 'clips')).filter((name) => name.endsWith('.bak'));
      expect(baks).toEqual([]);

      const undoRes = await fetch(`${started.url}/undo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file: 'clips/intro.json' }),
      });
      expect(undoRes.status).toBe(400); // 没写过，就没有 .bak
    } finally {
      await started.close();
      proj.dispose();
    }
  });
});
