// 成片编译单 HTML：读工程/内联资产/code.js/拍点，以及 writer /export 的 html-video / html-ppt 两种模式。
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileFilmHtml, defaultHtmlFileName } from '../../tools/export-html.mjs';
import { exportFilm } from '../../writer/projectops.mjs';
import { startWriterServer } from '../../writer/server.mjs';
import { cardProto, createProjectFixture } from '../support/fixtures.ts';

const texturedCard = () => {
  const proto = cardProto('texcard');
  const part = proto.parts[0];
  if (part?.paint.type === 'shape') {
    part.paint.texture = { src: 'media/tex/dot.png', rect: { x: 0, y: 0, w: 10, h: 10 } };
  }
  return proto;
};

const sampleClip = (id = 'intro') => ({
  id,
  duration: 2,
  exit: { kind: 'cut' as const },
  instances: [
    {
      id: 'title',
      proto: '',
      existence: { at: 0, dur: 2 },
      placement: { x: 960, y: 540, rot: 0, scale: 1 },
      text: {
        content: '导出测试',
        fontSize: 72,
        color: '#ffffff',
        weight: 'bold' as const,
        lineHeight: 1.2,
        align: 'center' as const,
        vertical: 'middle' as const,
        width: 800,
        minHeight: 100,
      },
    },
  ],
});

const codeSource = `export default {
  spec: { size: 100 },
  draw(raster, box, spec) {
    raster.rect(box.x, box.y, box.w, box.h, '#3d5a80');
  },
};`;

describe('compileFilmHtml · 单文件编译', () => {
  it('两套播放器均产出单个 HTML：内联脚本/拍点/纹理 base64 与 code.js 源码，不引用外部文件', async () => {
    const proj = createProjectFixture({
      id: 'demo/exp',
      title: '导出 <测试>',
      prototypes: {
        texcard: texturedCard(),
        spark: { kind: 'spark', engine: 'code', file: 'prototypes/spark/code.js', spec: {} } as never,
      },
      clip: sampleClip(),
      files: {
        'media/tex/dot.png': 'PNGDATA',
        'prototypes/spark/code.js': codeSource,
      },
    });
    try {
      const video = await compileFilmHtml(proj.root, { player: 'video' });
      expect(video.fileName).toBe('demo_exp-video.html');
      expect(video.bytes).toBeGreaterThan(50_000);
      expect(video.html.startsWith('<!doctype html>')).toBe(true);
      expect(video.html).toContain('window.__FILM_EXPORT__ = ');
      expect(video.html).toContain('data:image/png;base64,');
      expect(video.html).not.toContain('src="media/');
      expect(video.html).not.toContain('src="/@fs/');
      expect(video.html).not.toContain('<script src=');
      expect(video.html).not.toContain('导出 <测试>'); // 内联 JSON 的 `<` 已转义
      expect(video.html).toContain('导出 &lt;测试&gt;');
      expect(video.html).toContain('draw(raster, box, spec)'); // code.js 源码内联
      expect(video.html).toContain('"codes":{');
      const ppt = await compileFilmHtml(proj.root, { player: 'ppt' });
      expect(ppt.fileName).toBe('demo_exp-ppt.html');
      expect(ppt.plans).toEqual([{ entryT: 0, beats: [] }]);
      expect(ppt.html).toContain('"kind":"ppt"');
    } finally {
      proj.dispose();
    }
  });

  it('缺失纹理直接报编译错误，不悄悄剥图', async () => {
    const proj = createProjectFixture({
      prototypes: { texcard: texturedCard() },
      clip: sampleClip(),
    });
    try {
      await expect(compileFilmHtml(proj.root, { player: 'video' })).rejects.toThrow(/找不到原型 "texcard" 部件 "body" 的纹理/);
    } finally {
      proj.dispose();
    }
  });

  it('文件名清洗非法路径字符', () => {
    expect(defaultHtmlFileName('a/b:c*d', 'ppt')).toBe('a_b_c_d-ppt.html');
    expect(defaultHtmlFileName('  ', 'video')).toBe('film-video.html');
  });
});

describe('exportFilm · html-video / html-ppt', () => {
  it('默认写到工程 dist/，返回文件名/体积/相对路径', async () => {
    const proj = createProjectFixture({ clip: sampleClip() });
    try {
      const result = await exportFilm(proj.root, { mode: 'html-video' as never }, { fsRoot: proj.base });
      expect(result).toMatchObject({ ok: true, mode: 'html-video', file: 'demo-video.html', rel: 'dist/demo-video.html' });
      expect(result.out).toBe(path.join(proj.root, 'dist', 'demo-video.html'));
      expect(existsSync(result.out)).toBe(true);
      expect(statSync(result.out).size).toBe(result.bytes);
      expect(readFileSync(result.out, 'utf8')).toContain('window.__FILM_EXPORT__');
      const ppt = await exportFilm(proj.root, { mode: 'html-ppt' as never }, { fsRoot: proj.base });
      expect(ppt.file).toBe('demo-ppt.html');
      expect(ppt.rel).toBe('dist/demo-ppt.html');
    } finally {
      proj.dispose();
    }
  });

  it('POST /export 返回成片产物；编译失败返回 400', async () => {
    const proj = createProjectFixture({ clip: sampleClip() });
    const broken = createProjectFixture({ prototypes: { texcard: texturedCard() }, clip: sampleClip() });
    const started = await startWriterServer({ root: proj.root, fsRoot: proj.base });
    const brokenServer = await startWriterServer({ root: broken.root, fsRoot: broken.base });
    try {
      const res = await fetch(`${started.url}/export`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-project-root': proj.root },
        body: JSON.stringify({ mode: 'html-ppt' }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; file: string; rel: string; bytes: number };
      expect(body.ok).toBe(true);
      expect(body.file).toBe('demo-ppt.html');
      expect(existsSync(path.join(proj.root, 'dist', 'demo-ppt.html'))).toBe(true);
      const bad = await fetch(`${brokenServer.url}/export`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-project-root': broken.root },
        body: JSON.stringify({ mode: 'html-video' }),
      });
      expect(bad.status).toBe(400);
      const badBody = (await bad.json()) as { ok: boolean; errors: { message: string }[] };
      expect(badBody.ok).toBe(false);
      expect(badBody.errors[0]?.message).toContain('找不到');
    } finally {
      await started.close();
      await brokenServer.close();
      proj.dispose();
      broken.dispose();
    }
  });
});