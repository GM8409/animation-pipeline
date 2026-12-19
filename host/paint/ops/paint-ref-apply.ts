// M3-09 参考图的落盘三件事：写 `project.json`、上传资产、删资产。
//
// 抽出来的理由与 `commit-*.ts` 相同：钩子里只该有"什么时候做"，请求与校验在这里。
// 写工程成功才换 store（工程 + `project.json` 的 hash），失败把原因交回去显示。
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { commitProject } from '../../app/commit-project.ts';
import type { Project } from '../../../contract/schema/project.ts';

/** 写 `project.json`；成功返回 null，失败返回一句人话。 */
export async function writeProjectRef(next: Project): Promise<string | null> {
  const state = sceneStore.get();
  if (state.root === null || state.scene === null) return '没有打开的工程';
  const target = targetOf(state.root);
  if (target === null) return 'writer 没接上';
  try {
    const result = await commitProject(target, next, state.hashes['project.json']);
    sceneStore.set((prev) => (prev.scene === null ? prev : {
      ...prev,
      scene: { ...prev.scene, project: result.project },
      hashes: { ...prev.hashes, 'project.json': result.hash },
    }));
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** `targetOf(root).base` + 图片资产查询串（`<img>` 发不了请求头，root 走 `?root=`）。 */
export function refAssetUrl(root: string, path: string): string {
  const base = targetOf(root)?.base ?? '';
  return `${base}/asset?path=${encodeURIComponent(path)}&root=${encodeURIComponent(root)}`;
}

/** 上传一张图到指定资产目录（`media/ref` / `media/tex`）；返回工程根相对路径或错误。 */
export async function uploadAsset(file: Blob, dir: 'media/ref' | 'media/tex'): Promise<{ readonly path: string | null; readonly error: string | null }> {
  const state = sceneStore.get();
  const target = state.root === null ? null : targetOf(state.root);
  if (target === null) return { path: null, error: '没有打开的工程' };
  const response = await fetch(`${target.base}/asset?dir=${dir}`, {
    method: 'POST',
    headers: { 'content-type': file.type || 'application/octet-stream', 'x-project-root': target.root },
    body: file,
  });
  const body = (await response.json()) as { ok?: boolean; path?: string; errors?: { message: string }[] };
  if (!response.ok || body.ok !== true || body.path === undefined) {
    return { path: null, error: body.errors?.[0]?.message ?? `HTTP ${response.status}` };
  }
  return { path: body.path, error: null };
}

/** 上传一张图到 `media/ref/`；返回工程根相对路径或错误。 */
export async function uploadRef(file: File): Promise<{ readonly path: string | null; readonly error: string | null }> {
  return uploadAsset(file, 'media/ref');
}

/** 上传一张提取出来的纹理 PNG 到 `media/tex/`。 */
export async function uploadTexture(blob: Blob): Promise<{ readonly path: string | null; readonly error: string | null }> {
  return uploadAsset(blob, 'media/tex');
}

/** 删资产（已经不在也算成功）；失败不弹错，只留一句备注。 */
export async function deleteRef(url: string): Promise<void> {
  const state = sceneStore.get();
  const target = state.root === null ? null : targetOf(state.root);
  if (target === null) return;
  await fetch(`${target.base}/asset?path=${encodeURIComponent(url)}`, {
    method: 'DELETE',
    headers: { 'x-project-root': target.root },
  }).catch(() => undefined);
}
