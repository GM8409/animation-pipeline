// B0b2 · POST /init：空目录能直接开工，出来的目录必须能被 GET /scene 读
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/index.ts';
import { initProject } from '../../writer/projectops.mjs';
import { readProject } from '../../writer/read.mjs';
import { startWriterServer } from '../../writer/server.mjs';

const base = mkdtempSync(path.join(tmpdir(), 'anim-init-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('init · 骨架', () => {
  it('新建目录 → 骨架齐全，能被 readProject 直接读回来', async () => {
    const target = path.join(base, 'first-film');
    const result = await initProject(target, { fsRoot: base });

    expect(result.root).toBe(target);
    expect(existsSync(path.join(target, 'project.json'))).toBe(true);
    expect(existsSync(path.join(target, 'clips', 'intro.json'))).toBe(true);
    expect(existsSync(path.join(target, 'prototypes'))).toBe(true);
    expect(existsSync(path.join(target, 'prototypes', 'first-film', 'proto.json'))).toBe(true);
    expect(existsSync(path.join(target, 'media'))).toBe(true);

    const scene = await readProject(target);
    expect(scene.project.id).toBe('first-film');
    expect(scene.project.clips).toEqual([{ clip: 'intro', file: 'clips/intro.json' }]);
    expect(scene.project.fps).toBe(30);
    const clip = ClipCoreSchema.parse(JSON.parse(readFileSync(path.join(target, 'clips', 'intro.json'), 'utf8')));
    expect(clip).toEqual({ id: 'intro', duration: 3, exit: { kind: 'cut' }, instances: [] });
    // 新建工程 = 建一份素材：登记表与磁盘各有一份，且能读回一颗能开工的 fig
    expect(scene.project.prototypes).toEqual(['prototypes/first-film/proto.json']);
    expect(scene.prototypes.map((item) => item.proto.kind)).toEqual(['first-film']);
    const proto = scene.prototypes[0]?.proto;
    expect(proto?.engine).toBe('fig');
    expect(proto?.engine === 'fig' ? proto.bones.map((bone: { id: string }) => bone.id) : []).toEqual(['root']);
    expect(proto?.engine === 'fig' ? proto.layers : []).toEqual([{ id: 'layer1', name: '图层 1' }]);
    expect(proto?.engine === 'fig' ? proto.parts.map((part) => [part.id, part.bone, part.layer]) : []).toEqual([['body', 'root', 'layer1']]);
  });

  it('目录名带空格 → id 里没有空格（否则过不了 IdSchema）', async () => {
    const target = path.join(base, 'my film');
    const result = await initProject(target, { fsRoot: base });
    expect(result.id).toBe('my-film');
    expect((await readProject(target)).project.id).toBe('my-film');
  });

  it('已有空目录可以开工；非空目录一个字节都不动', async () => {
    const empty = path.join(base, 'empty-dir');
    mkdirSync(empty);
    await expect(initProject(empty, { fsRoot: base })).resolves.toMatchObject({ ok: true });

    const busy = path.join(base, 'busy-dir');
    mkdirSync(busy);
    writeFileSync(path.join(busy, 'keep.txt'), 'do not touch', 'utf8');
    await expect(initProject(busy, { fsRoot: base })).rejects.toMatchObject({ status: 409 });
    expect(readFileSync(path.join(busy, 'keep.txt'), 'utf8')).toBe('do not touch');
    expect(existsSync(path.join(busy, 'project.json'))).toBe(false);
  });

  it('出 fs-root 就拒', async () => {
    await expect(initProject(path.join(path.dirname(base), 'outsider'), { fsRoot: base })).rejects.toMatchObject(
      { name: 'PathError' },
    );
  });
});

describe('init · 经 http 走一遍（b2 的验收句）', () => {
  it('POST /init 出来的目录，GET /scene 能读', async () => {
    const started = await startWriterServer({ fsRoot: base });
    try {
      const target = path.join(base, 'from-http');
      const created = await fetch(`${started.url}/init`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dir: target, title: '从 http 建的' }),
      });
      expect(created.status).toBe(200);
      expect((await created.json()).ok).toBe(true);

      const scene = await fetch(`${started.url}/scene`, {
        headers: { 'x-project-root': target },
      });
      expect(scene.status).toBe(200);
      const body = await scene.json();
      expect(body.project.title).toBe('从 http 建的');
      expect(body.project.id).toBe('from-http');
      expect(body.prototypes).toHaveLength(1);

      const again = await fetch(`${started.url}/init`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dir: target }),
      });
      expect(again.status).toBe(409);
    } finally {
      await started.close();
    }
  });
});
