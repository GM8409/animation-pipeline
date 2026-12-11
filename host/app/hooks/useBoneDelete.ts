// B8d4 · 删骨落盘（draw 的 `deleteBone`：绑定依附骨头，删骨自动解绑）
//
// 为什么单独一个 hook 而不是塞进 `useBoneEdit`：那一个只写**一份**文件（proto.json），
// 删骨要写**两份**（clip 的 `binds` + 原型的骨表），顺序还有讲究——见 `commitDropBone`。
import { useCallback, useState } from 'react';
import { sceneStore } from '../state.ts';
import { targetOf } from '../openProject.ts';
import { commitDropBone } from '../commit.ts';
import { clipsWithFiles, findProto } from '../lookup.ts';
import { dispatchSession } from '../commands.ts';

export interface BoneDeleteHandle {
  /** 删一根骨（扫全段）：成功返回 true，失败把理由写进 `status`（不抛）。 */
  readonly remove: (kind: string, bone: string) => Promise<boolean>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useBoneDelete(): BoneDeleteHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const remove = useCallback(async (kind: string, bone: string): Promise<boolean> => {
    const state = sceneStore.get();
    if (state.scene === null || state.root === null) return false;
    const target = targetOf(state.root);
    if (target === null) return false;
    const found = findProto(state.scene, kind);
    if (found === null) {
      setStatus(`工程里没有原型 "${kind}"：原型表与磁盘不同步，先重开工程`);
      return false;
    }
    // 删骨要扫**全段**：`binds` 与 `pose:<骨>` 散在各段，只清当前段会让别的段在建舞台时报错。
    const clips = clipsWithFiles(state.scene).map((item) => ({
      file: item.file,
      clip: item.clip,
      base: state.hashes[item.file],
    }));

    setBusy(true);
    try {
      const result = await commitDropBone(target, found.path, found.proto, bone, clips, {
        proto: state.hashes[found.path],
      });
      sceneStore.set((prev) => {
        if (prev.scene === null) return prev;
        const byId = new Map(result.clips.map((item) => [item.clip.id, item.clip]));
        const clipsNext = prev.scene.clips.map((item) => byId.get(item.id) ?? item);
        const prototypes = prev.scene.prototypes.map((item) => (item.kind === kind ? result.proto.proto : item));
        const hashes = { ...prev.hashes, [found.path]: result.proto.hash };
        for (const item of result.clips) hashes[item.file] = item.hash;
        return { ...prev, scene: { ...prev.scene, clips: clipsNext, prototypes }, hashes };
      });
      // 选中的骨已经不存在了：不清掉的话，下一次点画布会拿一个指向空气的 ref 去命中。
      dispatchSession({ k: 'select.clear' });
      const segs = result.clips.length;
      const tail =
        result.unbound.length === 0
          ? '没有实例绑在它上面'
          : `${segs} 段共 ${result.unbound.length} 个实例已解绑`;
      const poseTail = result.tracks === 0 ? '' : `，清掉 ${result.tracks} 条姿态轨道`;
      const spent = result.proto.ms + result.clips.reduce((sum, item) => sum + item.ms, 0);
      setStatus(`已删骨 ${bone}：${tail}${poseTail}（${spent} ms）`);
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
