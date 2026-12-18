// B6c · 造 / 删实例：与 `useEditClip` 同一条链路（patch → 写盘 → 用写回的文档更新内存）
//
// 两件事共用一份 hook：它们是同一个"实例表在文件里"的两端——
// `addInstance` 加一条 `appear`，`removeInstance` 把它全部行为删掉。
//
// 2026-12-15 晚：并入 `useWriteThrough` 那条骨架（串行队列 + 409 重读重试）。
// 以前自己取 `state.hashes[file]` 当 base、不排队，连点两次「＋card」第二次就撞 409。
import { useCallback } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import { commitCreate, commitGroup, commitRemove, commitTransform } from '../commit.ts';
import type { CommitResult } from '../commit.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import type { InstanceTransform, NewInstance } from '../patch.ts';
import { landClip } from './land.ts';
import { useWriteThrough } from './write-through.ts';

export interface InstanceHandle {
  /** 造一个实例；`id` 不给就用 `proto` 名（重名会被 `freshId` 顺延成 `A-2`）。 */
  readonly create: (clipId: string, instance: Omit<NewInstance, 'id'> & { id?: string }) => Promise<boolean>;
  readonly remove: (clipId: string, id: string) => Promise<boolean>;
  /** 建组 / 解组（B8c0）：一次选中集 → 一条 `/op`。 */
  readonly group: (clipId: string, ids: readonly string[], mode: 'group' | 'ungroup') => Promise<boolean>;
  /** 改实例基础变换：拖 bbox / 四角缩放松手时一次写盘。 */
  readonly transform: (clipId: string, id: string, next: InstanceTransform) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useInstanceEdit(): InstanceHandle {
  const { run, status, busy } = useWriteThrough();

  /** 三条入口共用的壳：骨架排队 + 取当下 base，这里只做 patch → 写 → 用写回的那份替换内存。 */
  const apply = useCallback(
    async (
      clipId: string,
      make: (target: WriterTarget, clip: Clip, file: string, base: string | undefined) => Promise<CommitResult>,
      ok: string,
    ): Promise<boolean> => {
      let okFlag = false;
      await run(clipId, async ({ clip, file, target, base }) => {
        const result = await make(target, clip, file, base);
        landClip(file, result.clip, result.hash);
        okFlag = true;
        return `${ok}（${result.ms} ms）`;
      });
      return okFlag;
    },
    [run],
  );

  const create = useCallback(
    async (clipId: string, instance: Omit<NewInstance, 'id'> & { id?: string }) => {
      const spec: NewInstance = {
        id: instance.id ?? instance.proto,
        proto: instance.proto,
        x: instance.x,
        y: instance.y,
        at: instance.at,
        ...(instance.scale === undefined ? {} : { scale: instance.scale }),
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

  const transform = useCallback(
    async (clipId: string, id: string, next: InstanceTransform) =>
      await apply(
        clipId,
        (target, clip, file, base) => commitTransform(target, file, clip, id, next, base),
        `已变换 ${id}`,
      ),
    [apply],
  );

  return { create, remove, group, transform, status, busy };
}
