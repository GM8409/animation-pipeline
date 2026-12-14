// 段表的落内存（加段 / 删段共用）：`project.json` 换了，`clips` 数组跟着换，hash 各归各位。
//
// 为什么单独一处：`landClip` 只换"段内的那一份"，而段表是**两个文件**的事
// （`project.json` 的登记 + `clips/<id>.json` 本身）。写在这里，加段与删段就不会各自漏一个 hash
// ——漏记的后果不是"显示不对"，是下一次编辑必然 409。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Project } from '../../../contract/schema/project.ts';
import { sceneStore } from '../../scene-store.ts';
import { segmentFile } from '../patch-segment.ts';

export interface LandSegment {
  readonly project: Project;
  /** 加段时给新 clip；删段时给 null。 */
  readonly clip: Clip | null;
  readonly clipHash: string | null;
  /** `project.json` 写回后的 hash。 */
  readonly projectHash: string;
}

export function landSegments({ project, clip, clipHash, projectHash }: LandSegment): void {
  sceneStore.set((prev) => {
    if (prev.scene === null) return prev;
    // 顺序以 `project.json` 的登记表为准：`clips` 是播放顺序，内存里的数组不能自己排。
    const byId = new Map(prev.scene.clips.map((item) => [item.id, item]));
    if (clip !== null) byId.set(clip.id, clip);
    const clips = project.clips.map((entry) => byId.get(entry.clip)).filter((item): item is Clip => item !== undefined);
    const hashes: Record<string, string> = { ...prev.hashes, 'project.json': projectHash };
    if (clip !== null && clipHash !== null) hashes[segmentFile(clip.id)] = clipHash;
    return { ...prev, scene: { ...prev.scene, project, clips }, hashes };
  });
}