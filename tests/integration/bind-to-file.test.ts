// B8c2 · 绑定落到文件：真 writer，不 mock
//
// 抄 `test_bind_pick_on_group_binds_all_members` 的"整组 binds 都写上了"，
// 外加"解绑写空数组仍然过 schema"——这是 `binds: []` 与 `binds: 缺省` 同义的前提。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitBind } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';
import { bindsOf } from '../../host/app/patch-bind';

const bonesRoot = new URL('../../projects/bones/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const bindOf = (): { binds?: string[] } | undefined =>
  (JSON.parse(readFileSync(path.join(work, 'clips', 'pose.json'), 'utf8')) as {
    behaviors: { id: string; action: string; params: { binds?: string[] } }[];
  }).behaviors.find((behavior) => behavior.id === 'A' && behavior.action === 'appear')?.params;

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-bind-'));
  cpSync(bonesRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('绑定落盘', () => {
  it('把 A 绑到 root：pose.json 里 appear.params.binds 变成 ["root"]', async () => {
    const loaded = await loadScene(target);
    const { clip, file } = findClip(loaded.scene, 'pose');
    const result = await commitBind(target, file, clip, ['A'], ['root'], loaded.hashes[file]);
    expect(bindsOf(result.clip, 'A')).toEqual(['root']);
    expect(bindOf()?.binds).toEqual(['root']);
  });

  it('重载之后绑定还在（不是只改了内存）', async () => {
    const loaded = await loadScene(target);
    expect(bindsOf(findClip(loaded.scene, 'pose').clip, 'A')).toEqual(['root']);
  });

  it('解绑写空数组：文件里是 []，重载后仍是 []（不是把键删了）', async () => {
    const loaded = await loadScene(target);
    const { clip, file } = findClip(loaded.scene, 'pose');
    await commitBind(target, file, clip, ['A'], [], loaded.hashes[file]);
    expect(bindOf()?.binds).toEqual([]);

    const again = await loadScene(target);
    expect(bindsOf(findClip(again.scene, 'pose').clip, 'A')).toEqual([]);
  });

  // B8c4 的逐根解绑：hook 里就是"取剩下那些再交回 commitBind"，这条锁住那个组合的结果。
  it('绑三根再摘中间一根：只剩另外两根，重载后仍只剩两根', async () => {
    const loaded = await loadScene(target);
    const { clip, file } = findClip(loaded.scene, 'pose');
    const three = await commitBind(target, file, clip, ['A'], ['root', 'upper', 'fore'], loaded.hashes[file]);
    expect(bindsOf(three.clip, 'A')).toEqual(['root', 'upper', 'fore']);

    const rest = bindsOf(three.clip, 'A').filter((bone) => bone !== 'upper');
    const dropped = await commitBind(target, file, three.clip, ['A'], rest, three.hash);
    expect(bindsOf(dropped.clip, 'A')).toEqual(['root', 'fore']);
    expect(bindOf()?.binds).toEqual(['root', 'fore']);
  });
});
