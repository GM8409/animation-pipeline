// 剪辑区取景框的初值与落盘：`project.json` 的 `camera` 字段（编辑器元数据，不进产物）。
//
// 与参考图（`paint-ref-apply.ts`）同一条口径：写成功才换 store（用后端校验过的那份），
// 失败把原因交给 error-bus；同一份文件进 `write-queue` 串行、base 到轮到时现取，别自己撞 409。
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { serialized } from '../../write-queue.ts';
import { commitProject } from '../../app/commit-project.ts';
import { dismissError, publishError } from '../../error-bus.ts';
import { DEFAULT_CLIP_CAMERA } from '../canvas/clip-camera.ts';
import type { ClipCamera } from '../canvas/clip-camera.ts';
import type { Project } from '../../../contract/schema/project.ts';

/** 工程文件里记的取景框；没写过（老工程）就给默认 400×300。 */
export function cameraFromProject(project: Project | null | undefined): ClipCamera {
  const saved = project?.camera;
  if (saved === undefined) return DEFAULT_CLIP_CAMERA;
  return { x: saved.x, y: saved.y, w: saved.w, h: saved.h };
}

/** 把取景框写回 `project.json`；拖动中不写，松手 / 改宽高数值时写一次。 */
export function commitClipCamera(camera: ClipCamera): Promise<void> {
  return serialized('project.json', async () => {
    const state = sceneStore.get();
    if (state.root === null || state.scene === null) return;
    const target = targetOf(state.root);
    if (target === null) return;
    const next: Project = { ...state.scene.project, camera };
    try {
      const result = await commitProject(target, next, state.hashes['project.json']);
      sceneStore.set((prev) => (prev.scene === null ? prev : {
        ...prev,
        scene: { ...prev.scene, project: result.project },
        hashes: { ...prev.hashes, 'project.json': result.hash },
      }));
      dismissError();
    } catch (error) {
      publishError(`摄像机没写进去：${error instanceof Error ? error.message : String(error)}`);
    }
  });
}