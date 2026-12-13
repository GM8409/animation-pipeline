// B8j · 建素材（绘画台）：一条命令 + 一次重读，不在内存里拼
//
// 建完**整份重读** `/scene`（见 `paint-command.ts`）：登记表也变了，内存里只补一半就是第二个真理。
// 为什么不是"拼一份 proto 再 postDoc"：登记表与素材文件必须一起落地，两份文档在客户端拼就是
// 两个 op、两次可能失败中的一次——那是"存在但未登记"。所以这件事只有 writer 能保证原子性。
import { useCallback, useState } from 'react';
import { sceneCommand } from '../ops/paint-command.ts';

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
    setBusy(true);
    try {
      const out = await sceneCommand('/proto', {});
      if (!out.ok) {
        setStatus(`没建成：${out.error}`);
        return null;
      }
      setStatus(`已建素材 ${out.kind ?? ''}（空白：0 骨 0 部件）`);
      return out.kind;
    } finally {
      setBusy(false);
    }
  }, []);

  return { create, status, busy };
}
