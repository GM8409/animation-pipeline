// M4-01～03 · 素材（原型）的复制 / 重命名 / 删除 —— writer 侧边界。
//
// 口径：draw 的"工程"= 一个角色 = 这里的 `prototypes/<kind>/`。所以这三条命令动的是
// **目录 + 登记表**，必须"要么都成、要么什么都没发生"：
//   - 复制：目录副本里的 `proto.json` 要改成新 kind（不许"目录名 ≠ kind"）；
//   - 重命名：目录、`proto.json.kind`、`project.json` 三处同名；
//   - 删除：至少留一份；先摘登记表再删目录，删不掉要把登记表写回去。
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectSchema } from '../../contract/schema/project.ts';
import { deleteProto, duplicateProto, importDrawProto, nextCopyKind, renameProto } from '../../writer/proto-ops.mjs';

/** 读一份落盘 JSON 的字符串字段：票据版 `as` 会被 tsc 放过、会被运行时打脸，这里直接判。 */
const fieldOf = (file: string, key: string): string => {
  const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof json !== 'object' || json === null) throw new Error(`${file} 不是对象`);
  const value = Reflect.get(json, key);
  if (typeof value !== 'string') throw new Error(`${file} 的 ${key} 不是字符串`);
  return value;
};

let root = '';

const proto = (kind: string) => ({
  kind,
  engine: 'fig',
  unit: 1,
  bones: [],
  parts: [],
  layers: [{ id: 'layer1', name: '图层 1' }],
});

const project = (kinds: readonly string[]) => ({
  version: 1,
  id: 'p',
  title: 't',
  clips: [],
  output: { w: 100, h: 100 },
  framing: { aspect: 1, lock: true },
  prototypes: kinds.map((kind) => `prototypes/${kind}/proto.json`),
});

const put = (kind: string): void => {
  const dir = path.join(root, 'prototypes', kind);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'proto.json'), JSON.stringify(proto(kind), null, 2));
  writeFileSync(path.join(dir, 'extra.txt'), 'payload');
};

const registry = (): string[] => {
  const parsed = ProjectSchema.safeParse(JSON.parse(readFileSync(path.join(root, 'project.json'), 'utf8')));
  if (!parsed.success) throw new Error('project.json 过不了 schema');
  return [...parsed.data.prototypes];
};

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'anim-proto-'));
  mkdirSync(path.join(root, 'prototypes'), { recursive: true });
  put('arm');
  put('twoquad');
  writeFileSync(path.join(root, 'project.json'), JSON.stringify(project(['arm', 'twoquad']), null, 2));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('复制素材', () => {
  it('拷目录、改副本 kind、追加登记表，别的文件一起带走', async () => {
    const result = await duplicateProto(root, { kind: 'arm' });
    expect(result.kind).toBe('arm 副本');
    expect(existsSync(path.join(root, 'prototypes', 'arm 副本', 'extra.txt'))).toBe(true);
    const copied = fieldOf(path.join(root, 'prototypes', 'arm 副本', 'proto.json'), 'kind');
    expect(copied).toBe('arm 副本');
    expect(registry()).toEqual(['prototypes/arm/proto.json', 'prototypes/twoquad/proto.json', 'prototypes/arm 副本/proto.json']);
    // 原件不动
    expect(fieldOf(path.join(root, 'prototypes', 'arm', 'proto.json'), 'kind')).toBe('arm');
  });

  it('再复制一次叫「arm 副本 2」；没有的素材报 404', async () => {
    await duplicateProto(root, { kind: 'arm' });
    expect((await duplicateProto(root, { kind: 'arm' })).kind).toBe('arm 副本 2');
    await expect(duplicateProto(root, { kind: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  it('nextCopyKind：占用就往后数，数到 99 就停', () => {
    expect(nextCopyKind('a', new Set())).toBe('a 副本');
    expect(nextCopyKind('a', new Set(['a 副本']))).toBe('a 副本 2');
    const all = new Set(['a 副本', ...Array.from({ length: 98 }, (_, i) => `a 副本 ${i + 2}`)]);
    expect(() => nextCopyKind('a', all)).toThrow();
  });
});

describe('重命名素材', () => {
  it('目录、proto.json.kind、登记表三处同名，磁盘上不留旧目录', async () => {
    const result = await renameProto(root, { kind: 'arm', next: 'limb' });
    expect(result.kind).toBe('limb');
    expect(existsSync(path.join(root, 'prototypes', 'arm'))).toBe(false);
    const moved = fieldOf(path.join(root, 'prototypes', 'limb', 'proto.json'), 'kind');
    expect(moved).toBe('limb');
    expect(registry()).toEqual(['prototypes/limb/proto.json', 'prototypes/twoquad/proto.json']);
  });

  it('撞名 / 带斜杠 / 不存在都拒绝，且不动磁盘', async () => {
    await expect(renameProto(root, { kind: 'arm', next: 'twoquad' })).rejects.toMatchObject({ status: 409 });
    await expect(renameProto(root, { kind: 'arm', next: 'a/b' })).rejects.toMatchObject({ status: 400 });
    await expect(renameProto(root, { kind: 'arm', next: '  ' })).rejects.toMatchObject({ status: 400 });
    await expect(renameProto(root, { kind: 'nope', next: 'x' })).rejects.toMatchObject({ status: 404 });
    expect(readdirSync(path.join(root, 'prototypes')).sort()).toEqual(['arm', 'twoquad']);
  });

  it('名字里的空格照收（draw 的「… 副本」就是带空格的）', async () => {
    expect((await renameProto(root, { kind: 'arm', next: 'arm 2' })).kind).toBe('arm 2');
    expect(registry()).toEqual(['prototypes/arm 2/proto.json', 'prototypes/twoquad/proto.json']);
  });
});

describe('删除素材', () => {  it('摘登记表 + 删目录，剩一份', async () => {
    const result = await deleteProto(root, { kind: 'arm' });
    expect(result.remaining).toBe(1);
    expect(existsSync(path.join(root, 'prototypes', 'arm'))).toBe(false);
    expect(registry()).toEqual(['prototypes/twoquad/proto.json']);
  });

  it('最后一份删不掉（409），登记表原样', async () => {
    await deleteProto(root, { kind: 'arm' });
    await expect(deleteProto(root, { kind: 'twoquad' })).rejects.toMatchObject({ status: 409 });
    expect(registry()).toEqual(['prototypes/twoquad/proto.json']);
  });
});

describe('导入 draw 骨架（M4-04）', () => {
  const drawRig = () => ({
    kind: 'mirror',
    bones: [
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'armL', parent: 'root', x: 0, y: -0.5, ang: 30, len: 1, limit: [10, 30], mirror: 'R' },
    ],
    sockets: { handL: { bone: 'armL', at: [0.5, 0.2], mirror: 'R' } },
  });

  it('落盘成展开后的原型：R 骨在、limit 取反、sockets 变数组，部件留空', async () => {
    const result = await importDrawProto(root, { draw: drawRig() });
    expect(result.kind).toBe('mirror');
    const saved = JSON.parse(readFileSync(path.join(root, 'prototypes', 'mirror', 'proto.json'), 'utf8'));
    expect(saved.bones.map((b: { id: string }) => b.id)).toEqual(['root', 'armL', 'armR']);
    expect(saved.bones[2]).toMatchObject({ y: 0.5, ang: -30, limit: [-30, -10] });
    expect(saved.sockets.map((s: { id: string }) => s.id)).toEqual(['handL', 'handR']);
    expect(saved.parts).toEqual([]);
    expect(registry()).toContain('prototypes/mirror/proto.json');
    await expect(importDrawProto(root, { draw: drawRig() })).rejects.toMatchObject({ status: 409 });
  });
});
