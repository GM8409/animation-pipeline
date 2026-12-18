// B8d4 · 删骨落到两份事实：`proto.json` 少一根骨（挂它的部件解绑）、`clips/pose.json` 少一条轨道
//
// 抄 draw 的 `deleteBone`：绑定依附骨头，删骨自动解绑。2026-12-12 起绑定在**原型**上
// （`part.bone`），所以解绑在 `deleteBoneOf` 里完成；clip 侧只剩 `pose:<骨>` 轨道要清。
// 这条测两件事：两个文件都真的变了；被拒时**一个字节都没动**（拒绝要干净）。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitDropBone } from '../../host/app/commit';
import { clipsWithFiles, findProto } from '../../host/lookup';
import { boneTreeOf, partBindsOf } from '../../runtime/bones';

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

/**
 * 一次删骨：扫全段 + 改原型（与已下线的剪辑页 `useBoneDelete` 同一条路，走 `editBoneOf` →
 * `deleteBoneOf` 的单骨口径）。
 *
 * 这条测的是**非对象态**的单骨删骨（draw 的 `deleteBone`：有子骨拒、只删叶）——删叶 `fore`
 * 后 `root/upper` 保留是它的正确行为。对象态选择集删骨走 draw 的 `deleteBoneTrees`
 * （`boneTreeIds`：选中任意骨→回到根删整棵树），在 `runtime/interpreters/fig-delete.ts`，
 * 回归见 `tests/unit/fig-struct-extra.test.ts` 与 `tests/behavior/test_paint_bone_select.py`。
 */
const drop = async (bone: string) => {
  const { scene, hashes } = await loadScene(target);
  const proto = findProto(scene, 'arm')!;
  const clips = clipsWithFiles(scene).map((item) => ({ ...item, base: hashes[item.file] }));
  return await commitDropBone(target, proto.path, proto.proto, bone, clips, { proto: hashes[proto.path] });
};

describe('删骨：两份事实一起变', () => {
  it('删 fore（末骨）→ 原型少一根、`foreArm` 解绑、姿态轨道清掉', async () => {
    const { scene } = await loadScene(target);
    const { clip } = clipsWithFiles(scene)[0]!;
    expect(clip.behaviors.some((behavior) => behavior.action === 'pose:fore')).toBe(true);

    const out = await drop('fore');
    expect(out.tracks).toBe(1);
    expect(out.clips.map((item) => item.file)).toEqual([CLIP]);

    // 重读：骨表里没有 fore，部件解绑成无骨，姿态轨道也没有（留一条 `pose:fore` 整帧就不出）
    const after = await loadScene(target);
    const proto = findProto(after.scene, 'arm')!.proto;
    expect(boneTreeOf(proto).map((node) => node.id)).toEqual(['root', 'upper']);
    expect(partBindsOf(proto)).toEqual([
      { id: 'upperArm', bone: 'upper' },
      { id: 'foreArm', bone: null },
    ]);
    expect(clipsWithFiles(after.scene)[0]!.clip.behaviors.some((behavior) => behavior.action === 'pose:fore')).toBe(false);
    // 磁盘上也是（不是只有内存变了）
    expect(onDisk(PROTO)).not.toContain('"id": "fore"');
    expect(onDisk(CLIP)).not.toContain('pose:fore');
  });
});

describe('删骨被拒：一口都不动', () => {
  it('有子骨时拒，且两个文件一个字节都没变', async () => {
    const protoBefore = onDisk(PROTO);
    const clipBefore = onDisk(CLIP);

    await expect(drop('root')).rejects.toThrow(/还有子骨/);

    expect(onDisk(PROTO)).toBe(protoBefore);
    expect(onDisk(CLIP)).toBe(clipBefore);
  });
});
