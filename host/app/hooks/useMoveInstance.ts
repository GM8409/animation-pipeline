// B6b · 拖完之后的那一次写盘（与 `useEditClip` 同构，只是"改什么"从时间参数换成位移）
//
// 2026-12-15 晚：并入 `useWriteThrough` 那条骨架（串行队列 + 409 重读重试）。
// 以前自己取 `state.hashes[file]` 当 base、不排队，连拖两下第二下就被自己的旧 hash 撞 409。
import { useCallback } from 'react';
import { setMoveStatus } from '../state.ts';
import { commitInstance } from '../commit.ts';
import { landClip } from './land.ts';
import { useWriteThrough } from './write-through.ts';
import type { MoveDelta } from '../patch.ts';

export interface MoveHandle {
  /** 一次拖动 = 一次写盘。失败不抛，写进 `status`（壳只显示）。 */
  readonly move: (clipId: string, ids: readonly string[], delta: MoveDelta) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useMoveInstance(): MoveHandle {
  const { run, status, busy } = useWriteThrough();

  const move = useCallback(
    async (clipId: string, ids: readonly string[], delta: MoveDelta): Promise<boolean> => {
      let ok = false;
      await run(clipId, async ({ clip, file, target, base }) => {
        const result = await commitInstance(target, file, clip, ids, delta, base);
        landClip(file, result.clip, result.hash);
        // 工具栏在另一个组件里，看不到骨架那份 status：拖成功也要落到小 store。
        setMoveStatus(`已平移 ${ids.length} 个（${result.ms} ms）`);
        ok = true;
        return `已平移 ${ids.length} 个 · 写入 ${file}（${result.ms} ms）`;
      });
      // 骨架自己把原因说了（publishStatus）；小 store 只落一句"没成"，别让工具栏静默。
      if (!ok) setMoveStatus('这次平移没落盘');
      return ok;
    },
    [run],
  );

  return { move, status, busy };
}
