// B8d4 · 删骨落盘（draw 的 `deleteBone`：绑定依附骨头，删骨自动解绑）
//
// 为什么单独一个 hook 而不是塞进 `useBoneEdit`：那一个只写**一份**文件（proto.json），
// 删骨要写**两份**（clip 的 `binds` + 原型的骨表），顺序还有讲究——见 `commitDropBone`。
import { useCallback, useState } from 'react';
import { sceneStore } from '../state.ts';
import { targetOf } from '../openProject.ts';
import { commitDropBone } from '../commit.ts';
import { findClip, findProto } from '../lookup.ts';
import { dispatchSession } from '../commands.ts';

export interface BoneDeleteHandle {
  /** 删一根骨（`clipId` = 此刻播放头所在那一段）：成功返回 true，失败把理由写进 `status`（不抛）。 */
  readonly remove: (clipId: string, kind: string, bone: string) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useBoneDelete(): BoneDeleteHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const remove = useCallback(async (clipId: string, kind: string, bone: string): Promise<boolean> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;
    const found = findProto(state.scene, kind);
    if (found === null) {
      setStatus(`工程里没有原型 "${kind}"：原型表与磁盘不同步，先重开工程`);
      return false;
    }
    // 绑定落在哪一段：调用方给的就是"此刻播放头所在的那一段"（与 `useBindInstance` 同一条）。
    const { clip, file } = findClip(state.scene, clipId);

    setBusy(true);
    try {
      const result = await commitDropBone(
        target,
        file,
        clip,
        found.path,
        found.proto,
        bone,
        { clip: state.hashes[file], proto: state.hashes[found.path] },
      );
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const clips = prev.scene.clips.map((item) => (item.id === result.clip.clip.id ? result.clip.clip : item));
        const prototypes = prev.scene.prototypes.map((item) => (item.kind === kind ? result.proto.proto : item));
        return {
          ...prev,
          scene: { ...prev.scene, clips, prototypes },
          hashes: { ...prev.hashes, [file]: result.clip.hash, [found.path]: result.proto.hash },
        };
      });
      // 选中的骨已经不存在了：不清掉的话，下一次点画布会拿一个指向空气的 ref 去命中。
      dispatchSession({ k: 'select.clear' });
      const tail =
        result.unbound.length === 0
          ? '没有实例绑在它上面'
          : `${result.unbound.length} 个实例已解绑（${result.unbound.join('、')}）`;
      const poseTail = result.tracks === 0 ? '' : `，清掉 ${result.tracks} 条姿态轨道`;
      setStatus(`已删骨 ${bone}：${tail}${poseTail}（${result.proto.ms + result.clip.ms} ms）`);
      return true;
    } catch (error) {
      setStatus(`没删成：${error instanceof Error ? error.message : String(error)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { remove, status, busy };
}
