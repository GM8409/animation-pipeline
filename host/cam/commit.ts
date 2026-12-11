// B4b · 一次摄像编辑 = patch → 校验 → 落盘 → 用写回的那份更新内存
//
// 与 `host/app/commit.ts` 同一条链，但**不复用那个文件**：摄像区要能单独删掉
// （arch-5 I2 第 5 条），所以这里不把绘画区的编辑逻辑（`patchBehavior`）拉进来。
// 只需要三样：纯函数、`postDoc`、`validate`——都来自 runtime / store，与绘画区无关。
import type { Clip } from '../../contract/schema/clip.ts';
import { ClipSchema } from '../../contract/schema/index.ts';
import { validate } from '../../contract/validate.ts';
import { postDoc } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import type { CamEdit } from './commands.ts';
import { addCamKey, delCamKey, patchCamKey } from './patchCam.ts';

/** 纯函数：把一条摄像命令应用到 clip 上。抛错的是数据问题（不存在 / 同 at / 删到空）。 */
export function applyCamEdit(clip: Clip, edit: CamEdit): Clip {
  switch (edit.kind) {
    case 'rect':
      return patchCamKey(clip, edit.at, edit.rect);
    case 'add':
      return addCamKey(clip, edit.at, edit.rect);
    case 'del':
      return delCamKey(clip, edit.at);
  }
}

export interface CamCommit {
  readonly clip: Clip;
  readonly ms: number;
}

export async function commitCam(
  target: WriterTarget,
  file: string,
  clip: Clip,
  edit: CamEdit,
): Promise<CamCommit> {
  const next = applyCamEdit(clip, edit);
  const posted = await postDoc(target, file, next);
  // 内存里换成后端校验过的那一份：本地 `next` 与它一旦不同，"看起来刚写过"就是假文档。
  const checked = validate<Clip>(ClipSchema, posted.doc, file);
  if (!checked.ok) throw new Error(`${file} 写回后校验失败：${JSON.stringify(checked.errors)}`);
  return { clip: checked.data, ms: posted.ms };
}

/** 找 clip 的文件名（project.json 的段表是唯一映射）。找不到就指出是哪一个。 */
export function camFileOf(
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
