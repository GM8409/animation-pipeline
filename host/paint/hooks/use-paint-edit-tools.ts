// 编辑态工具组（从 `usePaintState` 切出，压主 hook 的函数硬线）：
// 快捷键 / 删除键 / 归点笔刷会话 / 拆面拾取 / 手绘橡皮会话，各自是已有 hook，这里只打包调用。
import { usePaintKeys } from './paint-keys.ts';
import { useEditDelete } from './usePaintEditDelete.ts';
import { usePaintWeight } from './usePaintWeight.ts';
import type { PaintWeightOptions } from './usePaintWeight.ts';
import { usePaintFacePick } from './usePaintFacePick.ts';
import { usePaintBrushSession } from './paint-brush-session.ts';
import { paintActions } from '../ops/paint-mutations.ts';
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';

export interface PaintEditTools {
  readonly weight: ReturnType<typeof usePaintWeight>;
  readonly split: ReturnType<typeof usePaintFacePick>;
  readonly brush: ReturnType<typeof usePaintBrushSession>;
}

/**
 * 主 hook 里散落的局部变量打包成工具组参数。回调体（Esc 退工具、Delete 删选中、清空子态）
 * 也在这层拼，`usePaintState` 只递变量，不再写箭头。
 */
export interface EditToolsDeps {
  readonly mode: Parameters<typeof usePaintKeys>[0];
  readonly setMode: Parameters<typeof usePaintKeys>[1];
  readonly setBone: Parameters<typeof usePaintKeys>[2];
  readonly setCreateTool: (tool: PaintCreateTool | null) => void;
  readonly cancelPending: () => void;
  readonly setAddMode: (mode: PaintAddMode | null) => void;
  readonly setEditSub: (sub: PaintEditSub) => void;
  readonly selParts: readonly string[];
  readonly selBones: readonly string[];
  readonly actions: ReturnType<typeof paintActions>;
  readonly clearSelection: () => void;
  readonly history: { readonly undo: () => void; readonly redo: () => void };
  readonly nudge: { readonly step: number; readonly nudge: (dx: number, dy: number) => void };
  readonly weight: PaintWeightOptions;
  readonly facePick: Parameters<typeof usePaintFacePick>;
  readonly brush: Parameters<typeof usePaintBrushSession>;
  readonly deleteSel: Parameters<typeof useEditDelete>[0];
  readonly setPoint: (point: number | null) => void;
  readonly setPoint2: (point: number | null) => void;
  readonly setEdges: (edges: readonly (readonly [number, number])[]) => void;
  readonly setFaces: (faces: readonly number[]) => void;
}

export function makeEditToolsPack(d: EditToolsDeps): Parameters<typeof usePaintEditTools>[0] {
  return {
    keys: [d.mode, d.setMode, d.setBone, () => {
      d.setCreateTool(null);
      d.cancelPending();
      d.setAddMode(null);
    }, d.setEditSub, () => {
      if (d.selParts.length + d.selBones.length > 0) {
        void d.actions.onDeleteSelection(d.selParts, d.selBones).then((ok) => { if (ok) d.clearSelection(); });
      }
    }, d.history.undo, d.history.redo, (dx, dy) => d.nudge.nudge(dx * d.nudge.step, dy * d.nudge.step)],
    deleteSel: d.deleteSel,
    deleteActions: d.actions,
    deleteClear: (kind) => {
      if (kind === 'point') { d.setPoint(null); d.setPoint2(null); } else if (kind === 'edge') d.setEdges([]);
      else d.setFaces([]);
    },
    weight: d.weight,
    facePick: d.facePick,
    brush: d.brush,
  };
}

/** 各组参数按已有 hook 的签名原样透传，不在这层重声明类型（防漂移）。 */
export function usePaintEditTools(pack: {
  readonly keys: Parameters<typeof usePaintKeys>;
  readonly deleteSel: Parameters<typeof useEditDelete>[0];
  readonly deleteActions: ReturnType<typeof paintActions>;
  readonly deleteClear: Parameters<typeof useEditDelete>[2];
  readonly weight: PaintWeightOptions;
  readonly facePick: Parameters<typeof usePaintFacePick>;
  readonly brush: Parameters<typeof usePaintBrushSession>;
}): PaintEditTools {
  usePaintKeys(...pack.keys);
  useEditDelete(pack.deleteSel, pack.deleteActions, pack.deleteClear);
  const weight = usePaintWeight(pack.weight);
  const split = usePaintFacePick(...pack.facePick);
  const brush = usePaintBrushSession(...pack.brush);
  return { weight, split, brush };
}
