// B8d4 · 删骨落到素材事实：`proto.json` 少一根骨（挂它的部件解绑）
//
// 夹具由代码生成；删叶成功、有子骨被拒且文件一个字节都不动。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitProto } from '../../host/app/commit-proto';
import { findProto } from '../../host/lookup';
import { boneTreeOf, editBoneOf, partBindsOf } from '../../runtime/bones';
import { createArmFixture } from '../support/fixtures.ts';

const PROTO = 'prototypes/arm/proto.json';

let proj: ReturnType<typeof createArmFixture>;
let target: WriterTarget;
let close: () => Promise<void>;

const onDisk = (file: string): string => readFileSync(path.join(proj.root, file), 'utf8');

beforeAll(async () => {
  proj = createArmFixture();
  const started = await startWriterServer({ root: proj.root, fsRoot: proj.base });
  target = { base: started.url, root: proj.root };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  proj?.dispose();
});

describe('删骨：原型文件真的变', () => {
  it('删 fore（末骨）→ 原型少一根、`foreArm` 解绑', async () => {
    const { scene, hashes } = await loadScene(target);
    const found = findProto(scene, 'arm')!;
    const out = editBoneOf(found.proto, { k: 'delete', bone: 'fore' });
    expect(out).not.toBeNull();
    await commitProto(target, found.path, out!.proto, hashes[PROTO]);

    const after = await loadScene(target);
    const proto = findProto(after.scene, 'arm')!.proto;
    expect(boneTreeOf(proto).map((node) => node.id)).toEqual(['root', 'upper']);
    expect(partBindsOf(proto)).toEqual([
      { id: 'upperArm', bone: 'upper' },
      { id: 'foreArm', bone: null },
    ]);
    expect(onDisk(PROTO)).not.toContain('"id": "fore"');
  });
});

describe('删骨被拒：一个字节都不动', () => {
  it('有子骨时拒，且 proto.json 没变', async () => {
    const protoBefore = onDisk(PROTO);
    const { scene } = await loadScene(target);
    const found = findProto(scene, 'arm')!;
    expect(() => editBoneOf(found.proto, { k: 'delete', bone: 'root' })).toThrow(/还有子骨/);
    expect(onDisk(PROTO)).toBe(protoBefore);
  });
});