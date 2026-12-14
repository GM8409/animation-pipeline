// B8d2 · 撤销落到文件：真 writer，不 mock
//
// 抄 draw `test_drag_bone_end_changes_length_and_undo` 的后半段：改完 `len` 之后点撤销，
// 值回到改之前。这里把"点按钮"换成"`undoLast` 走 `/undo` 再读回"，
// 判据一样：磁盘与重读出来的 proto 都是旧值。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitProto } from '../../host/app/commit-proto';
import { findProto } from '../../host/app/lookup';
import { forgetWritten, lastWritten } from '../../host/app/last-write';
import { clearHistory } from '../../host/app/history';
import { UndoError, undoLast } from '../../host/app/undo';
import { boneTreeOf, editBoneOf } from '../../runtime/bones';

const bonesRoot = new URL('../../projects/bones/', import.meta.url);
const FILE = 'prototypes/arm/proto.json';

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const lenOf = (id: string): number => {
  const raw = JSON.parse(readFileSync(path.join(work, FILE), 'utf8')) as {
    bones: { id: string; len: number }[];
  };
  return raw.bones.find((bone) => bone.id === id)!.len;
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-undo-'));
  cpSync(bonesRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

beforeEach(() => {
  forgetWritten();
  clearHistory();
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('撤销一次', () => {
  it('这个会话还没写过：撤销有序失败（不是静默 no-op）', async () => {
    await expect(undoLast(target)).rejects.toThrow(UndoError);
    await expect(undoLast(target)).rejects.toThrow(/还没有可撤销/);
    expect(lastWritten()).toBeNull();
  });

  it('改 upper 长度 → 撤销 → 磁盘与重读都是旧值', async () => {
    const before = lenOf('upper');
    const { scene, hashes } = await loadScene(target);
    const found = findProto(scene, 'arm')!;
    const out = editBoneOf(found.proto, { k: 'len', bone: 'upper', len: 200 });
    await commitProto(target, found.path, out!.proto, hashes[FILE]);
    expect(lastWritten()).toBe(FILE);
    expect(lenOf('upper')).toBe(200);

    const undone = await undoLast(target);
    expect(undone.files).toEqual([FILE]);
    // 磁盘回去了
    expect(lenOf('upper')).toBe(before);
    // 读回来的整份工程也回去了（不是只有磁盘对、内存还是新的）
    expect(boneTreeOf(findProto(undone.scene, 'arm')!.proto).find((node) => node.id === 'upper')?.len).toBe(before);
  });

  it('undo 只有一级：连撤两次内容不变（第二次是把同一版 .bak 再放一次，不是回到更早）', async () => {
    const { scene, hashes } = await loadScene(target);
    const found = findProto(scene, 'arm')!;
    const original = found.proto;
    await commitProto(target, found.path, editBoneOf(original, { k: 'len', bone: 'fore', len: 90 })!.proto, hashes[FILE]);
    const again = await loadScene(target);
    const second = findProto(again.scene, 'arm')!;
    await commitProto(target, second.path, editBoneOf(second.proto, { k: 'len', bone: 'fore', len: 80 })!.proto, again.hashes[FILE]);
    expect(lenOf('fore')).toBe(80);

    const once = await undoLast(target);
    expect(once.files).toEqual([FILE]);
    expect(lenOf('fore')).not.toBe(80);
    const afterOnce = lenOf('fore');
    // 第二次：`.bak` 还在（undo 只 rename 不删），所以还是成功——但值已经回不到"更早那一版"
    await expect(undoLast(target)).resolves.toMatchObject({ files: [FILE] });
    expect(lenOf('fore')).toBe(afterOnce);
  });

  it('给了 before 就走撤销栈：连撤两次一层层退（不再卡在 .bak 的一级上）', async () => {
    const before90 = lenOf('fore');
    const { scene, hashes } = await loadScene(target);
    const found = findProto(scene, 'arm')!;
    const step90 = editBoneOf(found.proto, { k: 'len', bone: 'fore', len: 91 })!.proto;
    await commitProto(target, found.path, step90, hashes[FILE], found.proto);
    expect(lenOf('fore')).toBe(91);

    const again = await loadScene(target);
    const second = findProto(again.scene, 'arm')!;
    await commitProto(target, second.path, editBoneOf(second.proto, { k: 'len', bone: 'fore', len: 71 })!.proto, again.hashes[FILE], second.proto);
    expect(lenOf('fore')).toBe(71);

    await undoLast(target);
    expect(lenOf('fore')).toBe(91);
    await undoLast(target);
    expect(lenOf('fore')).toBe(before90);
  });
});
