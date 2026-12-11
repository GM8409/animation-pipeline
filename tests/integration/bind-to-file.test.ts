// 2026-12-12 · 绑定落到文件：真 writer，不 mock（绑定在**素材**上，写 proto.json）
//
// draw 的 `shape.binds` 是 shape 自己的字段；我们的对应物是 `part.bone`。所以"绑定落盘"
// = 改 `prototypes/arm/proto.json`，与剪辑侧的 clip 文件无关——这条同时守住那个边界：
// 解绑之后 `pose.json` 一个字节都不该变。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitProto } from '../../host/app/commit-proto';
import { findProto } from '../../host/app/lookup';
import { editBoneOf, partBindsOf } from '../../runtime/bones';
import { measureFig } from '../../runtime/interpreters/fig';

const bonesRoot = new URL('../../projects/bones/', import.meta.url);
const PROTO = 'prototypes/arm/proto.json';
const CLIP = 'clips/pose.json';

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const onDisk = (file: string): string => readFileSync(path.join(work, file), 'utf8');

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

const bindOf = async (part: string, bone: string | null) => {
  const { scene, hashes } = await loadScene(target);
  const found = findProto(scene, 'arm')!;
  if (found.proto.engine !== 'fig') throw new Error('arm 不是 fig');
  const before = measureFig(found.proto, {});
  const out = editBoneOf(found.proto, { k: 'bone', part, bone });
  if (out === null) throw new Error('arm 不是 fig');
  const result = await commitProto(target, found.path, out.proto, hashes[found.path]);
  return { result, before };
};

describe('绑定落盘（素材侧）', () => {
  it('把 upperArm 解绑：proto.json 里它没有 bone 了，几何量出来一格不差', async () => {
    const clipBefore = onDisk(CLIP);
    const { result, before } = await bindOf('upperArm', null);
    expect(partBindsOf(result.proto)).toEqual([
      { id: 'upperArm', bone: null },
      { id: 'foreArm', bone: 'fore' },
    ]);
    expect(onDisk(PROTO)).toContain('"foreArm"');
    // 解绑要能还原成原样：静息盒子不变（`part.rot` 记朝向、`box` 换算到实例局部）
    expect(measureFig(result.proto as Parameters<typeof measureFig>[0], {})).toEqual(before);
    // 剪辑侧不动：绑定与 clip 无关
    expect(onDisk(CLIP)).toBe(clipBefore);
  });

  it('重载之后解绑还在（不是只改了内存）', async () => {
    const { scene } = await loadScene(target);
    expect(partBindsOf(findProto(scene, 'arm')!.proto)).toEqual([
      { id: 'upperArm', bone: null },
      { id: 'foreArm', bone: 'fore' },
    ]);
  });

  it('再绑回 upper：几何仍然不动，磁盘上是 `"bone": "upper"`', async () => {
    const { result, before } = await bindOf('upperArm', 'upper');
    expect(measureFig(result.proto as Parameters<typeof measureFig>[0], {})).toEqual(before);
    expect(onDisk(PROTO)).toContain('"bone": "upper"');
    const { scene } = await loadScene(target);
    expect(partBindsOf(findProto(scene, 'arm')!.proto)).toEqual([
      { id: 'upperArm', bone: 'upper' },
      { id: 'foreArm', bone: 'fore' },
    ]);
  });
});
