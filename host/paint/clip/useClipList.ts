// 剪辑区「片段」副栏的新建 / 删除（沿用旧剪辑页的加段 / 删段写盘口径，但不依赖旧页的播放头与状态库）。
//
// 加段：先落 clips/<id>.json，再改 project.json 登记；删段只摘登记不删文件。
// 新段默认 3s、空 behaviors、满画幅 cam 取景——所以「进入新片段 → 素材列表」天然是空列表。
import { useCallback, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../open-project.ts';
import { commitAddSegment, commitRemoveSegment } from '../../app/commit-segment.ts';
import { makeSegment, nextSegmentId } from '../../app/patch-segment.ts';
import { landSegments } from '../../app/hooks/land-segment.ts';

export interface ClipListHandle {
  /** 在末尾加一段，返回新段 id；失败返回 null。 */
  readonly add: () => Promise<string | null>;
  readonly remove: (id: string) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useClipList(): ClipListHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const add = useCallback(async (): Promise<string | null> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return null;
    const target = targetOf(state.root);
    if (target === null) return null;
    const { project, clips } = state.scene;
    const id = nextSegmentId(clips);
    const clip = makeSegment(id, project.output);

    setBusy(true);
    try {
      const result = await commitAddSegment(target, project, clip, state.hashes['project.json']);
      landSegments(result);
      setStatus(`${id} · ${clip.duration}s`);
      return id;
    } catch (error) {
      setStatus(`没加进去：${error instanceof Error ? error.message : String(error)}`);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const remove = useCallback(async (id: string): Promise<boolean> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;
    setBusy(true);
    try {
      const result = await commitRemoveSegment(target, state.scene.project, id, state.hashes['project.json']);
      landSegments(result);
      setStatus(`已删除 ${id}`);
      return true;
    } catch (error) {
      setStatus(`没删掉：${error instanceof Error ? error.message : String(error)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { add, remove, status, busy };
}