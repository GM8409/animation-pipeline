// B8j · 建素材（绘画台）：一条命令 + 一次重读，不在内存里拼
//
// 建完**整份重读** `/scene`，而不是把新 proto 塞进 store：登记表（`project.json.prototypes`）
// 也变了，内存里只补一半就是第二个真理。重读的代价是一趟 /scene，换来的是"素材列表、
// 登记表、hash 表"三者一定同源。
import { useCallback, useState } from 'react';
import { createProto, loadScene, SceneError } from '../store/dispatch.ts';
import { targetOf } from '../app/openProject.ts';
import { sceneStore } from '../app/state.ts';

export interface ProtoCreateHandle {
  /** 建一份空白素材，成功返回它的名字（拿它选中新素材）。 */
  readonly create: () => Promise<string | null>;
  readonly status: string | undefined;
  readonly busy: boolean;
}

export function useProtoCreate(): ProtoCreateHandle {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const create = useCallback(async (): Promise<string | null> => {
    const state = sceneStore.get();
    if (state.root === null) {
      setStatus('还没打开工程：先"新建…"或"打开…"');
      return null;
    }
    const target = targetOf(state.root);
    if (target === null) {
      setStatus('没配 writer：地址栏要带 ?writer=http://127.0.0.1:5180');
      return null;
    }
    setBusy(true);
    try {
      const made = await createProto(target);
      const loaded = await loadScene(target);
      sceneStore.set((prev) => ({ ...prev, scene: loaded.scene, hashes: loaded.hashes }));
      setStatus(`已建素材 ${made.kind}（空白：0 骨 0 部件）`);
      return made.kind;
    } catch (error) {
      setStatus(
        error instanceof SceneError && error.issues.length > 0
          ? `没建成：${error.message}：${error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')}`
          : `没建成：${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { create, status, busy };
}
