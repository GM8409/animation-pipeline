// B8c0 · 组写到文件里：真 writer，不 mock
//
// 抄 `test_group_selects_whole_group_and_ungroup` 的"文件里有一条组"与"解组后 groups 为空"，
// 外加 draw 的 `pruneLayerGroups`：删掉成员之后，组在**同一次写盘**里解散。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { loadScene } from '../../host/store/dispatch';
import type { Scene, WriterTarget } from '../../host/store/dispatch';
import { commitGroup, commitRemove } from '../../host/app/commit';
import { findClip } from '../../host/app/lookup';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let target: WriterTarget;
let close: () => Promise<void>;

const sceneNow = async (): Promise<Scene> => (await loadScene(target)).scene;
/** 带乐观锁基线的读数：`base` 必须来自 `/scene` 的 hashes，不能是空。 */
const loadedNow = async () => await loadScene(target);
const groupsOnDisk = (): unknown =>
  (JSON.parse(readFileSync(path.join(work, 'clips', 'intro.json'), 'utf8')) as { groups?: unknown }).groups;

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-group-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  target = { base: started.url, root: work };
  close = started.close;
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('建组 / 解组落盘', () => {
  it('建组：intro.json 多一条 groups，成员就是选中的两个', async () => {
    const loaded = await loadedNow();
    const { clip, file } = findClip(loaded.scene, 'intro');
    const result = await commitGroup(target, file, clip, ['A', 'T:line1'], 'group', loaded.hashes[file]);
    expect(result.clip.groups).toHaveLength(1);
    expect([...(result.clip.groups?.[0]?.ids ?? [])].sort()).toEqual(['A', 'T:line1']);

    const onDisk = groupsOnDisk() as { ids: string[]; name: string }[];
    expect(onDisk).toHaveLength(1);
    expect([...onDisk[0]!.ids].sort()).toEqual(['A', 'T:line1']);
    expect(onDisk[0]!.name).toBe('组合 1');
  });

  it('重载之后组还在，且摊平表能查到成员', async () => {
    const scene = await sceneNow();
    expect(scene.groups.get('A')).toEqual(['A', 'T:line1']);
    expect(scene.groups.get('T:line1')).toEqual(['A', 'T:line1']);
  });

  it('解组：文件里的 groups 整个没了', async () => {
    const loaded = await loadedNow();
    const { clip, file } = findClip(loaded.scene, 'intro');
    const result = await commitGroup(target, file, clip, ['A'], 'ungroup', loaded.hashes[file]);
    expect(result.clip.groups).toBeUndefined();
    expect(groupsOnDisk()).toBeUndefined();
  });

  it('删成员：组在同一次写盘里解散（draw 的 pruneLayerGroups）', async () => {
    const loaded = await loadedNow();
    const { clip, file } = findClip(loaded.scene, 'intro');
    const grouped = await commitGroup(target, file, clip, ['A', 'T:line1'], 'group', loaded.hashes[file]);
    expect(grouped.clip.groups).toHaveLength(1);

    const next = await commitRemove(target, file, grouped.clip, 'T:line1', grouped.hash);
    expect(next.clip.groups).toBeUndefined();
    expect(groupsOnDisk()).toBeUndefined();
  });
});
