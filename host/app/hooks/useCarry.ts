// 段表的"接上一段"开关：勾上就把 entry 写成"上一段收尾时在场的人"。
//
// 这样剪辑流程里第一条跨段的路才能被手测到：不改夹具数据也能让 A 从 intro 走到 body。
// 名单从 `runtime/carry.ts::tailIdsOf` 现算，不读坞里传进来的旧快照（同写盘骨架的纪律）。
import { useCallback } from 'react';
import { landClip } from './land.ts';
import { useWriteThrough } from './write-through.ts';
import { commitCarry } from '../commit-carry.ts';

export interface CarryHandle {
  /** 把 `clipId` 的 entry 换成 `entry`（空数组 = 不承接）。 */
  readonly set: (clipId: string, entry: readonly string[]) => Promise<void>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useCarry(): CarryHandle {
  const { run, status, busy } = useWriteThrough();

  const set = useCallback(
    (clipId: string, entry: readonly string[]) =>
      run(clipId, async ({ clip, file, target, base }) => {
        const result = await commitCarry(target, file, clip, entry, base);
        if (result.ms === 0 && result.hash === (base ?? '')) return '名单没变：什么都没写';
        landClip(file, result.clip, result.hash);
        return entry.length === 0 ? `这一段不再承接上一段` : `这一段接着 ${result.clip.entry.join('、')} 演`;
      }),
    [run],
  );

  return { set, status, busy };
}