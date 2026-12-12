// B8j · POST /proto：已有工程里建一份空白素材，登记表与磁盘必须同时到位
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createProto, initProject } from '../../writer/projectops.mjs';
import { readProject } from '../../writer/read.mjs';
import { startWriterServer } from '../../writer/server.mjs';

const base = mkdtempSync(path.join(tmpdir(), 'anim-proto-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const fresh = async (name: string): Promise<string> => {
  const root = path.join(base, name);
  await initProject(root, { fsRoot: base });
  return root;
};

describe('proto · 建素材', () => {
  it('自动编号：空号是 proto1，写空白 fig（0 骨 0 部件），登记进 project.json', async () => {
    const root = await fresh('auto');
    const result = await createProto(root);

    expect(result).toMatchObject({ ok: true, kind: 'proto1', file: 'prototypes/proto1/proto.json' });
    expect(existsSync(path.join(root, 'prototypes', 'proto1', 'proto.json'))).toBe(true);
    // 新建的素材文件没有"上一版"，不该造 bak；project.json 有旧版，必须有 bak
    expect(existsSync(path.join(root, 'prototypes', 'proto1', 'proto.json.bak'))).toBe(false);
    expect(existsSync(path.join(root, 'project.json.bak'))).toBe(true);

    const scene = await readProject(root);
    expect(scene.project.prototypes).toContain('prototypes/proto1/proto.json');
    const proto = scene.prototypes.find((item) => item.proto.kind === 'proto1')?.proto;
    expect(proto?.engine === 'fig' ? proto.bones : null).toEqual([]);
    expect(proto?.engine === 'fig' ? proto.parts : null).toEqual([]);
    // 空白素材也带默认层：下次进来图层树有落点，不是运行时假树
    expect(proto?.engine === 'fig' ? proto.layers : null).toEqual([{ id: 'layer1', name: '图层 1' }]);
  });

  it('连续建两份 → proto1、proto2，各自登记一次', async () => {
    const root = await fresh('twice');
    await createProto(root);
    const second = await createProto(root);
    expect(second.kind).toBe('proto2');
    const scene = await readProject(root);
    expect(scene.project.prototypes).toEqual([
      'prototypes/twice/proto.json',
      'prototypes/proto1/proto.json',
      'prototypes/proto2/proto.json',
    ]);
  });

  it('指定名字照用；重名 409 且不动磁盘', async () => {
    const root = await fresh('named');
    await createProto(root, { kind: 'face' });
    const before = readFileSync(path.join(root, 'project.json'), 'utf8');

    await expect(createProto(root, { kind: 'face' })).rejects.toMatchObject({ status: 409 });
    expect(readFileSync(path.join(root, 'project.json'), 'utf8')).toBe(before);
  });

  it('该名字的目录已有东西 → 409，不覆盖别人的文件', async () => {
    const root = await fresh('occupied');
    const dirty = path.join(root, 'prototypes', 'proto1');
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(dirty, { recursive: true });
    writeFileSync(path.join(dirty, 'keep.txt'), 'x');

    await expect(createProto(root)).rejects.toMatchObject({ status: 409 });
    expect(existsSync(path.join(dirty, 'keep.txt'))).toBe(true);
    expect((await readProject(root)).project.prototypes).toHaveLength(1);
  });

  it('走 HTTP：POST /proto 带 X-Project-Root 能建，响应含 kind/file', async () => {
    const root = await fresh('http');
    const server = await startWriterServer({ fsRoot: base });
    try {
      const response = await fetch(`${server.url}/proto`, {
        method: 'POST',
        headers: { 'x-project-root': root, 'content-type': 'application/json' },
        body: '{}',
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, kind: 'proto1' });
    } finally {
      await server.close();
    }
  });
});
