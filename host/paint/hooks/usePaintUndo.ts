// 绘画台的撤销：先丢内存草稿，再撤上一份落盘文档（后端 `.bak`，一级），回来清掉可能失效的选中。
//
// 撤销本身仍由 `host/app/hooks/useUndo.ts` 做；这里只补绘画台的一步——草稿不落盘，
// 不能让它挡在撤销前面；撤完骨 / 部件 / 点索引都可能变，统一回对象态重选。
import { useUndo } from '../../app/hooks/useUndo.ts';

interface Cancellable {
  readonly cancel: () => void;
}

export function usePaintUndo(draft: Cancellable, onReset: () => void) {
  const undo = useUndo();
  const run = (): void => {
    draft.cancel();
    void undo.undo().then((ok) => {
      if (ok) onReset();
    });
  };
  return { run, status: undo.status, busy: undo.busy };
}
