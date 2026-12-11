// B8e · 删骨扫**全段**：原型跨段共享，`pose:<骨>` 轨道散在各段
//
// 为什么单独立一条：`drop-bone.test.ts` 用的是只有一个 clip 的工程，删骨只清一段也能绿。
// 真机的工程是三段共用一套原型（intro/body/outro），只清当前段会留下指向空气的 `pose:fore`，
// `buildStage` 抛错、整份工程建不出舞台——这正是审阅报告 F2 的那条。
// （2026-12-12 起绑定在原型上，clip 侧只剩轨道；扫全段依然必须。）
//
// 两件事一起守：① 两段都真的被清；② 一次删骨写了几份文件，撤销一次能整体回（反序）。
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { WriterTarget } from '../../host/store/dispatch';
import { commitDropBone } from '../../host/app/commit';
import { clipsWithFiles, findProto } from '../../host/app/lookup';
import { forgetWritten } from '../../host/app/last-write';
import { undoLast } from '../../host/app/undo';
import { buildStage } from '../../runtime/render';
import { partBindsOf } from '../../runtime/bones';

const bonesRoot = new URL('../../projects/bones/', import.meta.url);
const PROTO = 'prototypes/arm/proto.json';
const CLIP1 = 'clips/pose.json';
const CLIP2 = 'clips/pose2.json';

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-drop-all-'));
  cpSync(bonesRoot, work, { recursive: true });

  // 造第二段：同一个原型、同样绑着 fore、同样有一条 pose:fore——"共用原型的另一段"
  const second = JSON.parse(readFileSync(path.join(work, CLIP1), 'utf8')) as { id: string };
  second.id = 'pose2';
  writeFileSync(path.join(work, CLIP2), JSON.stringify(second, null, 2), 'utf8');
  const project = JSON.parse(readFileSync(path.join(work, 'project.json'), 'utf8')) as {
    clips: { clip: string; file: string }[];
  };
  project.clips.push({ clip: 'pose2', file: CLIP2 });
  writeFileSync(path.join(work, 'project.json'), JSON.stringify(project, null, 2), 'utf8');

  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  forgetWritten();
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

const onDisk = (file: string): string => readFileSync(path.join(work, file), 'utf8');

const stageOf = async (): Promise<void> => {
  const { scene } = await loadScene(target);
  // 建得出来才算"工程没被锁死"：悬空的 pose:fore 会在这里抛。
  await buildStage(scene.project, scene.clips, scene.prototypes);
};

describe('删骨扫全段', () => {
  it('两段都清掉 fore；舞台建得出来；撤销一次把三份文件一起回', async () => {
    const { scene, hashes } = await loadScene(target);
    const proto = findProto(scene, 'arm')!;
    const all = clipsWithFiles(scene);
    expect(all.map((item) => item.file).sort()).toEqual([CLIP1, CLIP2]);
    for (const item of all) {
      expect(item.clip.behaviors.some((behavior) => behavior.action === 'pose:fore')).toBe(true);
    }
    await expect(stageOf()).resolves.toBeUndefined();

    const out = await commitDropBone(
      target,
      proto.path,
      proto.proto,
      'fore',
      all.map((item) => ({ ...item, base: hashes[item.file] })),
      { proto: hashes[proto.path] },
    );
    expect(out.clips.map((item) => item.file).sort()).toEqual([CLIP1, CLIP2]);
    expect(out.tracks).toBe(2);

    // 磁盘：两段都没有 fore 的轨道，原型也没有这根骨、旧部件解绑成无骨
    for (const file of [CLIP1, CLIP2]) expect(onDisk(file)).not.toContain('pose:fore');
    expect(onDisk(PROTO)).not.toContain('"id": "fore"');
    expect(partBindsOf(findProto((await loadScene(target)).scene, 'arm')!.proto)).toEqual([
      { id: 'upperArm', bone: 'upper' },
      { id: 'foreArm', bone: null },
    ]);
    // 这才是"只清当前段"会红的那一条
    await expect(stageOf()).resolves.toBeUndefined();

    // 撤销一次：三份文件全部回到删骨之前（不是只回最后写的 proto）
    const undone = await undoLast(target);
    expect([...undone.files].sort()).toEqual([CLIP1, CLIP2, PROTO].sort());
    expect(onDisk(PROTO)).toContain('"id": "fore"');
    for (const file of [CLIP1, CLIP2]) expect(onDisk(file)).toContain('pose:fore');
    const after = await loadScene(target);
    expect(partBindsOf(findProto(after.scene, 'arm')!.proto)).toEqual([
      { id: 'upperArm', bone: 'upper' },
      { id: 'foreArm', bone: 'fore' },
    ]);
    await expect(stageOf()).resolves.toBeUndefined();
  });
});
