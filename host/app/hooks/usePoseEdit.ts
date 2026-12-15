// B7e · 拖骨落盘：与 `useEditClip` / `useInstanceEdit` 同一条链路（patch → 写盘 → 用写回的那份更新内存）
//
// 单独一个 hook 而不塞进 `useEditClip`：拖骨在**没有块**时会新增一块（bid 是新的），
// 坞那条路只改已有块。两种写入的失败文案与撤销边界不同，混在一个出口里日后分不清。
//
// 2026-12-15 晚：并入 `useWriteThrough` 那条骨架（串行队列 + 409 重读重试）。
import { useCallback } from 'react';
import { commitPose } from '../commit.ts';
import { landClip } from './land.ts';
import { useWriteThrough } from './write-through.ts';
import type { PoseSet } from '../patch.ts';

export interface PoseHandle {
  /** 一次拖动 = 一条 `/op`：覆盖当前时刻就改块，没有就新建块。失败写进 `status`，不抛。 */
  readonly pose: (clipId: string, set: PoseSet) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function usePoseEdit(): PoseHandle {
  const { run, status, busy } = useWriteThrough();

  const pose = useCallback(
    async (clipId: string, set: PoseSet): Promise<boolean> => {
      let ok = false;
      await run(clipId, async ({ clip, file, target, base }) => {
        const result = await commitPose(target, file, clip, set, base);
        landClip(file, result.clip, result.hash);
        ok = true;
        return `已写入 ${set.bone} ${Math.round(set.deg)}°（${result.ms} ms）`;
      });
      return ok;
    },
    [run],
  );

  return { pose, status, busy };
}
