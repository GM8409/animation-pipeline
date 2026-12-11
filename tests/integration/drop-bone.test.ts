// B8d4 · 删骨落到两份文件：`proto.json` 少一根骨、`clips/pose.json` 少一条绑定
//
// 抄 draw 的 `deleteBone` 返回 `unbound`：绑定依附骨头，删骨自动解绑——我们这份绑定在
// clip 的 `appear.params.binds` 上，所以"删骨"天生是**跨文件**的一次编辑。这条测的就是
// 两件事：两个文件都真的变了；被拒时**一个字节都没动**（拒绝要干净）。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitDropBone } from '../../host/app/commit';
import { findClip, findProto } from '../../host/app/lookup';
import { bindsOf } from '../../host/app/patch-bind';
import { boneTreeOf } from '../../runtime/bones';

const bonesRoot = new URL('../../projects/bones/', import.meta.url);
const PROTO = 'prototypes/arm/proto.json';
const CLIP = 'clips/pose.json';

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-drop-'));
  cpSync(bonesRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

const onDisk = (file: string): string => readFileSync(path.join(work, file), 'utf8');

describe('删骨：两份文件一起变', () => {
  it('删 fore（末骨、无部件）→ 原型少一根、实例的 binds 里没有 fore 了', async () => {
    const { scene, hashes } = await loadScene(target);
    const proto = findProto(scene, 'arm')!;
    const { clip, file } = findClip(scene, 'pose');
    expect(bindsOf(clip, 'A')).toEqual(['root', 'upper', 'fore']);

    const out = await commitDropBone(target, file, clip, proto.path, proto.proto, 'fore', {
      clip: hashes[file],
      proto: hashes[PROTO],
    });
    expect(out.unbound).toEqual(['A']);
    expect(out.tracks).toBe(1);

    // 重读：骨表里没有 fore，绑定里也没有，姿态轨道也没有（留一条 `pose:fore` 整帧就不出）
    const after = await loadScene(target);
    expect(boneTreeOf(findProto(after.scene, 'arm')!.proto).map((node) => node.id)).toEqual(['root', 'upper']);
    expect(bindsOf(findClip(after.scene, 'pose').clip, 'A')).toEqual(['root', 'upper']);
    expect(findClip(after.scene, 'pose').clip.behaviors.some((behavior) => behavior.action === 'pose:fore')).toBe(false);
    // 磁盘上也是（不是只有内存变了）
    expect(onDisk(PROTO)).not.toContain('"id": "fore"');
    expect(onDisk(CLIP)).toContain('"root",\n          "upper"');
  });
});

describe('删骨被拒：一口都不动', () => {
  it('有子骨时拒，且两个文件一个字节都没变', async () => {
    const { scene, hashes } = await loadScene(target);
    const proto = findProto(scene, 'arm')!;
    const { clip, file } = findClip(scene, 'pose');
    const protoBefore = onDisk(PROTO);
    const clipBefore = onDisk(CLIP);

    await expect(
      commitDropBone(target, file, clip, proto.path, proto.proto, 'root', {
        clip: hashes[file],
        proto: hashes[PROTO],
      }),
    ).rejects.toThrow(/还有子骨/);

    expect(onDisk(PROTO)).toBe(protoBefore);
    expect(onDisk(CLIP)).toBe(clipBefore);
  });
});
