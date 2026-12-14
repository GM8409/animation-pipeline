// 加段 / 删段的钩子（段表级，不是段内那一份 clip）。
//
// 为什么不能用 `useWriteThrough`：那条骨架的第一步是"按 clipId 找 clip"，而加段的时候
// 段还不存在；删段的时候要找的是"哪一段要被摘掉"，不是段里的东西。形状不同，就不硬塞。
//
// 加完跳过去：新段接在最后，播放头还在原处的话人会觉得"点了没反应"——
// 这和"加块之后播放头跟着新块走"是同一条纪律（2026-12-15 手测拍板）。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { timelineStore } from '../state.ts';
import { targetOf } from '../../open-project.ts';
import { dispatchSession } from '../commands.ts';
import { commitAddSegment, commitRemoveSegment } from '../commit-segment.ts';
import { makeSegment, nextSegmentId } from '../patch-segment.ts';
import { landSegments } from './land-segment.ts';
import { useSay } from '../status.ts';

export interface SegmentHandle {
  /** 在末尾加一段，并把播放头跳到它的起点。 */
  readonly add: () => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useEditSegment(): SegmentHandle {
  const [say, status] = useSay();
  const [busy, setBusy] = useState(false);

  const add = useCallback(async (): Promise<void> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return;
    const target = targetOf(state.root);
    if (target === null) return;
    const { project, clips } = state.scene;
    const id = nextSegmentId(clips);
    const clip = makeSegment(id, project.output);

    setBusy(true);
    try {
      const result = await commitAddSegment(target, project, clip, state.hashes['project.json']);
      landSegments(result);
      // 新段的起点 = 加之前所有段的时长之和（它接在最后）。
      const start = clips.reduce((sum, item) => sum + item.duration, 0);
      dispatchSession({ k: 'seek', t: start });
      say(`已加一段 ${id} · ${clip.duration}s（${result.ms} ms）`);
    } catch (error) {
      // 失败可能只写成了前半截（clip 文件落了、登记没落）：磁盘上会留一个孤儿文件，
      // 不影响工程可读，但要说出来，不然"重试"看起来像什么都没发生。
      say(`没加进去：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  const remove = useCallback(async (id: string): Promise<void> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return;
    const target = targetOf(state.root);
    if (target === null) return;
    setBusy(true);
    try {
      const result = await commitRemoveSegment(target, state.scene.project, id, state.hashes['project.json']);
      landSegments(result);
      // 删掉的可能是播放头所在的那段：原地 seek 一次，`clampT` 会按新的总长把它夹回去。
      dispatchSession({ k: 'seek', t: timelineStore.get().t });
      say(`已删一段 ${id}（${result.ms} ms）· Ctrl+Z 可还原`);
    } catch (error) {
      say(`没删掉：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  return { add, remove, status, busy };
}