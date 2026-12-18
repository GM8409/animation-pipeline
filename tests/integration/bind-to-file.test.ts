// 2026-12-12 · 绑定落到文件：真 writer，不 mock（绑定在**素材**上，写 proto.json）
//
// 绑定 = 改 `prototypes/arm/proto.json`；夹具由代码生成，不读真实工程。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitProto } from '../../host/app/commit-proto';
import { findProto } from '../../host/lookup';
import { editBoneOf, partBindsOf } from '../../runtime/bones';
import { measureFig } from '../../runtime/interpreters/fig';
import { createArmFixture } from '../support/fixtures.ts';

const PROTO = 'prototypes/arm/proto.json';

let proj: ReturnType<typeof createArmFixture>;
let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const onDisk = (file: string): string => readFileSync(path.join(work, file), 'utf8');

beforeAll(async () => {
  proj = createArmFixture();
  work = proj.root;
  const started = await startWriterServer({ root: work, fsRoot: proj.base });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  proj?.dispose();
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
    const { result, before } = await bindOf('upperArm', null);
    expect(partBindsOf(result.proto)).toEqual([
      { id: 'upperArm', bone: null },
      { id: 'foreArm', bone: 'fore' },
    ]);
    expect(onDisk(PROTO)).toContain('"foreArm"');
    // 解绑要能还原成原样：静息盒子不变（`part.rot` 记朝向、`box` 换算到实例局部）
    expect(measureFig(result.proto as Parameters<typeof measureFig>[0], {})).toEqual(before);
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
