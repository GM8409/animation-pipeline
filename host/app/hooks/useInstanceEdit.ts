// B6c · 造 / 删实例：与 `useEditClip` 同一条链路（patch → 写盘 → 用写回的文档更新内存）
//
// 两件事共用一份 hook：它们是同一个"实例表在文件里"的两端——
// `addInstance` 加一条 `appear`，`removeInstance` 把它全部行为删掉。
import { useCallback, useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { commitCreate, commitGroup, commitRemove } from '../commit.ts';
import { findClip } from '../../lookup.ts';
import type { CommitResult } from '../commit.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import type { NewInstance } from '../patch.ts';
import { useSay } from '../status.ts';

export interface InstanceHandle {
  /** 造一个实例；`id` 不给就用 `proto` 名（重名会被 `freshId` 顺延成 `A-2`）。 */
  readonly create: (clipId: string, instance: Omit<NewInstance, 'id'> & { id?: string }) => Promise<boolean>;
  readonly remove: (clipId: string, id: string) => Promise<boolean>;
  /** 建组 / 解组（B8c0）：一次选中集 → 一条 `/op`。 */
  readonly group: (clipId: string, ids: readonly string[], mode: 'group' | 'ungroup') => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useInstanceEdit(): InstanceHandle {
  const [say, status] = useSay();
  const [busy, setBusy] = useState(false);

  /** 三条入口共用的壳：找文件 → 写 → 用写回的那份替换内存 → 记一句状态。`base` 一并透传给 `/op`。 */
  const apply = useCallback(
    async (
      clipId: string,
      make: (target: WriterTarget, clip: Clip, file: string, base: string | undefined) => Promise<CommitResult>,
      ok: string,
    ): Promise<boolean> => {
      const state = sceneStore.get();
      if (state.scene === null || state.root === null) return false;
      const target = targetOf(state.root);
      if (target === null) return false;
      const { clip, file } = findClip(state.scene, clipId);

      setBusy(true);
      try {
        const result = await make(target, clip, file, state.hashes[file]);
        sceneStore.set((prev) => {
          if (prev.scene === null) return prev;
          const clips = prev.scene.clips.map((item) => (item.id === result.clip.id ? result.clip : item));
          return { ...prev, scene: { ...prev.scene, clips }, hashes: { ...prev.hashes, [file]: result.hash } };
        });
        say(`${ok}（${result.ms} ms）`);
        return true;
      } catch (error) {
        say(`没写进去：${error instanceof Error ? error.message : String(error)}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const create = useCallback(
    async (clipId: string, instance: Omit<NewInstance, 'id'> & { id?: string }) => {
      const spec: NewInstance = {
        id: instance.id ?? instance.proto,
        proto: instance.proto,
        x: instance.x,
        y: instance.y,
        at: instance.at,
      };
      return await apply(
        clipId,
        (target, clip, file, base) => commitCreate(target, file, clip, spec, base),
        `已新建 ${spec.id}`,
      );
    },
    [apply],
  );

  const remove = useCallback(
    async (clipId: string, id: string) =>
      await apply(
        clipId,
        (target, clip, file, base) => commitRemove(target, file, clip, id, base),
        `已删除 ${id}`,
      ),
    [apply],
  );

  const group = useCallback(
    async (clipId: string, ids: readonly string[], mode: 'group' | 'ungroup') =>
      await apply(
        clipId,
        (target, clip, file, base) => commitGroup(target, file, clip, ids, mode, base),
        mode === 'group' ? `已组合 ${ids.length} 个实例` : '已解组',
      ),
    [apply],
  );

  return { create, remove, group, status, busy };
}
