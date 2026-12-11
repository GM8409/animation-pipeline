// B7j · 改结构落到 proto.json：改骨长 / 加子骨之后，重读出来的骨链真的变了
//
// 与 `pose-to-file` 的区别：那条写 clip（一段片子），这条写**素材**。素材是几只实例共享的，
// 所以判据不能只是"文件里多了个数"，必须是"重读之后同一根骨变长、新骨出现在树的正确位置"。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitProto } from '../../host/app/commit-proto';
import { findProto } from '../../host/app/lookup';
import { boneSticksOf, boneTreeOf, editBoneOf } from '../../runtime/bones';

const bonesRoot = new URL('../../projects/bones/', import.meta.url);
const FILE = 'prototypes/arm/proto.json';

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async () => await loadScene(target);

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-fig-'));
  cpSync(bonesRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('改骨长：写 proto，重读生效', () => {
  it('按 kind 找到原型路径，upper 60 → 140 之后 fore 的起点右移 80', async () => {
    const { scene, hashes } = await sceneNow();
    const found = findProto(scene, 'arm');
    expect(found?.path).toBe(FILE);
    const before = boneSticksOf(found!.proto, {}).find((stick) => stick.id === 'fore');
    expect(before?.x1).toBeCloseTo(120, 6);

    const out = editBoneOf(found!.proto, { k: 'len', bone: 'upper', len: 140 });
    await commitProto(target, found!.path, out!.proto, hashes[FILE]);

    const reread = await sceneNow();
    const after = boneSticksOf(findProto(reread.scene, 'arm')!.proto, {}).find((stick) => stick.id === 'fore');
    expect(after?.x1).toBeCloseTo(140, 6);
    // 磁盘上也是这个数（不是只有内存变了）
    expect(readFileSync(path.join(work, FILE), 'utf8')).toContain('"len": 140');
    // base 链跟着换：新的 hash 就是磁盘的 hash
    expect(reread.hashes[FILE]).not.toBe(hashes[FILE]);
  });
});

describe('加子骨：写 proto，树里多一层', () => {
  it('在 fore 下加骨 → 重读有 4 根，新骨 depth 3 且接在 fore 末端', async () => {
    const { scene, hashes } = await sceneNow();
    const found = findProto(scene, 'arm')!;
    const before = boneSticksOf(found.proto, {}).find((stick) => stick.id === 'fore');
    const out = editBoneOf(found.proto, { k: 'add', parent: 'fore' });
    const born = out!.bone;
    await commitProto(target, found.path, out!.proto, hashes[FILE]);

    const reread = await sceneNow();
    const proto = findProto(reread.scene, 'arm')!.proto;
    const nodes = boneTreeOf(proto);
    expect(nodes).toHaveLength(4);
    expect(nodes.at(-1)).toMatchObject({ id: born, parent: 'fore', depth: 3, len: 60 });
    // 新骨起点 = fore 的末端
    const tip = boneSticksOf(proto, {}).find((stick) => stick.id === born);
    expect(tip?.x1).toBeCloseTo(before!.x2, 6);
    expect(tip?.y1).toBeCloseTo(before!.y2, 6);
  });

  it('旧 base 再写一次 → 409（素材的乐观锁和片子同一条路）', async () => {
    const { scene, hashes } = await sceneNow();
    const found = findProto(scene, 'arm')!;
    const stale = '0'.repeat(64);
    const out = editBoneOf(found.proto, { k: 'len', bone: 'root', len: 0 });
    await expect(commitProto(target, found.path, out!.proto, stale)).rejects.toMatchObject({
      message: expect.stringContaining('409'),
    });
    expect(hashes[FILE]).toMatch(/^[0-9a-f]{64}$/);
  });
});

// 抄 draw `test_reparent_keeps_world_pose_and_follows_parent`：换父之后
// **世界里的末端一格都不动**（不像改骨长那样会动），且 parent 真的写进了文件。
describe('换父骨：写 proto，重读生效且世界末端不动', () => {
  it('fore 从 upper 改挂到 root → 文件里 parent 变了，世界末端与改之前一致', async () => {
    const { scene, hashes } = await sceneNow();
    const found = findProto(scene, 'arm')!;
    const before = boneSticksOf(found.proto, {}).find((stick) => stick.id === 'fore')!;
    const out = editBoneOf(found.proto, { k: 'parent', bone: 'fore', parent: 'root' });
    await commitProto(target, found.path, out!.proto, hashes[FILE]);

    const reread = await sceneNow();
    const proto = findProto(reread.scene, 'arm')!.proto;
    expect(boneTreeOf(proto).find((node) => node.id === 'fore')?.parent).toBe('root');
    expect(readFileSync(path.join(work, FILE), 'utf8')).toContain('"parent": "root"');
    const after = boneSticksOf(proto, {}).find((stick) => stick.id === 'fore')!;
    expect(after.x1).toBeCloseTo(before.x1, 6);
    expect(after.y1).toBeCloseTo(before.y1, 6);
    expect(after.x2).toBeCloseTo(before.x2, 6);
    expect(after.y2).toBeCloseTo(before.y2, 6);
  });
});
