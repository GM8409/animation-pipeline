// B8c0 · 场景查找（从 `commit.ts` 切出来：那里 8 个值导出顶格，组要腾位置）
//
// 两条不变量只在这里写一次：
//   · `Scene.prototypes` 只有内容、没有路径；路径在 `project.prototypes` 里，**两者同序**
//     （`writer/read.mjs` 按那张表逐份读、逐一 push）；
//   · `Scene.clips` 与 `project.clips` 也同序，clip 的文件名只能从 project 那张表查。
import type { Clip } from '../contract/schema/clip.ts';
import type { Prototype } from '../contract/schema/prototype.ts';
import { frameAt } from '../runtime/render.ts';
import type { Stage } from '../runtime/render.ts';

/**
 * 选中的实例吃的是哪份素材；没选中（或这一帧它还没出现）就是 `null`。
 *
 * 只给"跳页带参数"用：剪辑跳到绘画台时把这条素材一并带过去，落地就是
 * 正在编的那份，而不是"先选一份素材"的空台面。
 */
export function protoOfSelection(stage: Stage | null, t: number, id: string | null): string | null {
  if (stage === null || id === null) return null;
  return frameAt(stage, t).instances.find((view) => view.id === id)?.proto ?? null;
}

/**
 * 按原型 kind 找它的文件与原文。
 * 这条不变量只写在这里：多一处"顺序应该一样"的假设，就多一处错位的机会。
 */
export function findProto(
  scene: { clips: readonly Clip[]; prototypes: readonly Prototype[]; project: { prototypes: string[] } },
  kind: string,
): { proto: Prototype; path: string } | null {
  const index = scene.prototypes.findIndex((proto) => proto.kind === kind);
  const path = scene.project.prototypes[index];
  const proto = scene.prototypes[index];
  if (index < 0 || path === undefined || proto === undefined) return null;
  return { proto, path };
}

/** 场景里找 clip 的文件名与内容；找不到就说清楚是哪一个。 */
export function findClip(
  scene: { clips: readonly Clip[]; project: { clips: { clip: string; file: string }[] } },
  clipId: string,
): { clip: Clip; file: string } {
  const clip = scene.clips.find((item) => item.id === clipId);
  const slot = scene.project.clips.find((item) => item.clip === clipId);
  if (clip === undefined || slot === undefined) {
    throw new Error(`工程里没有 clip "${clipId}"：它可能已被删掉，或 project.json 的表与磁盘不同步`);
  }
  return { clip, file: slot.file };
}

/**
 * 全部 clip 连同文件名（按 `project.clips` 的顺序，与 `scene.clips` **同序**）。
 *
 * 给"一次要扫全段"的编辑用（删骨：`pose:<骨>` 轨道散在各段里，只清播放头那一段
 * 会让别的段留一条指向空气的引用——加载期直接报错，整份工程建不出舞台）。
 * 2026-12-12 起绑定在原型上（`part.bone`），clip 侧只剩轨道要扫。
 */
export function clipsWithFiles(scene: {
  clips: readonly Clip[];
  project: { clips: { clip: string; file: string }[] };
}): { clip: Clip; file: string }[] {
  return scene.project.clips
    .map((slot) => {
      const clip = scene.clips.find((item) => item.id === slot.clip);
      return clip === undefined ? null : { clip, file: slot.file };
    })
    .filter((item): item is { clip: Clip; file: string } => item !== null);
}
