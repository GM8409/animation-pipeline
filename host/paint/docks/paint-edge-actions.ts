// 线坞的四个拓扑动作接线（挖洞 / 细分 / 围面 / 融并）：从 `PaintShell.tsx` 切出来只为压 400 行硬线。
// 每个动作都是"有选中部件才提交"，提交后清空线上选择（索引会变）。
import type { paintActions } from '../ops/paint-mutations.ts';

type Actions = ReturnType<typeof paintActions>;
type Edge = readonly [number, number];
type From = Parameters<Actions['onSubdivide']>[3];

export function edgeDockActions(
  actions: Actions,
  part: string | null,
  edges: readonly Edge[],
  clear: () => void,
  faces: readonly number[] = [],
  clearFace: () => void = () => undefined,
  picked: (id: string) => void = () => undefined,
): {
  readonly onHoleCut: () => void;
  readonly onSubdivide: (used: readonly Edge[], n: number, from?: From) => void;
  /** 细分实时会话：首次按默认段数立刻分，改段数从 `from` 基准重算，只占一步撤销。 */
  readonly onSubdivideLive: (used: readonly Edge[], n: number, from?: From) => void;
  /** 结束细分实时会话（「应用」）。 */
  readonly onSubdivideEnd: () => void;
  /** 取消细分实时会话（「取消」）：草稿还原到点「细分边」之前。 */
  readonly onSubdivideCancel: () => void;
  readonly onFillEdges: () => void;
  readonly onDissolveEdges: () => void;
  readonly onDeleteEdge: () => void;
  readonly onEdgePointsDelete: () => void;
  readonly onFilletEdges: (used: readonly Edge[], pct: number, segs: number, from?: From) => void;
  readonly onFilletFaces: (faces: readonly number[], pct: number, segs: number, from?: From) => void;
  /** 结束实时会话（「应用」）：下一次改圆角从当前几何重新起手。 */
  readonly onFilletEnd: () => void;
  /** 取消实时会话（「取消」）：草稿还原到进入圆角面板之前。 */
  readonly onFilletCancel: () => void;
  /** 「删除整面」：只删面，边全留成 wire。 */
  readonly onDeleteFace: () => void;
  /** 「删面清边」：面 + 只属于它的边一起清。 */
  readonly onDeleteFaceClean: () => void;
  /** 「消融面」：删面清边 + 收走只剩它用的点（点索引会变，线选择一起清）。 */
  readonly onMeltFace: () => void;
  /** 「融并面」：选中面之间的公共边化掉，合成一个面。 */
  readonly onDissolveFace: () => void;
  /** 「拆出选中面」：面复制成新部件，源部件消融这几面；成功后选中新部件。 */
  /** 拆出选中面（面复制成新部件，源部件消融这几面）。 */
  readonly onSplitFace: () => void;
  /** 三角化：按密度生成 / 重建（from 为进入面板时的轮廓基准）。 */
  readonly onTriangulateLive: (density: number, from?: From) => Promise<boolean>;
  readonly onTriangulateEnd: () => void;
  readonly onTriangulateCancel: () => void;
} {
  return {
    onHoleCut: () => {
      if (part !== null && edges.length >= 3) actions.onHoleCut(part, edges);
      clear();
    },
    onSubdivide: (used, n, from) => {
      if (part !== null) actions.onSubdivide(part, used, n, from);
      clear();
    },
    onSubdivideLive: (used, n, from) => {
      if (part === null) return;
      void actions.onSubdivideLive(part, used, n, from).then((ok) => {
        if (ok) clear();
      });
    },
    onSubdivideEnd: () => actions.onSubdivideEnd(),
    onSubdivideCancel: () => actions.onSubdivideCancel(),
    onFillEdges: () => {
      if (part !== null) actions.onFillEdges(part, edges);
      clear();
    },
    onDissolveEdges: () => {
      if (part !== null) actions.onDissolveEdges(part, edges);
      clear();
    },
    onDeleteEdge: () => {
      if (part !== null && edges.length > 0) actions.onDeleteEdge(part, [...edges]);
      clear();
    },
    onEdgePointsDelete: () => {
      if (part !== null) actions.onEdgePointsDelete(part, edges);
      clear();
    },
    /** 实时圆角：滑块每次变都从这个会话的基准快照重算；成功才清线选择（索引会变），失败保留选择便于调参。 */
    onFilletEdges: (used, pct, segs, from) => {
      if (part === null) return;
      void actions.onFilletEdges(part, used, pct, segs, from).then((ok) => {
        if (ok) clear();
      });
    },
    onFilletFaces: (faces, pct, segs, from) => {
      if (part === null) return;
      void actions.onFilletFaces(part, faces, pct, segs, from).then((ok) => {
        if (ok) clear();
      });
    },
    onFilletEnd: () => actions.onFilletEnd(),
    onFilletCancel: () => actions.onFilletCancel(),
    onTriangulateLive: (density, from) => {
      if (part === null) return Promise.resolve(false);
      return actions.onTriangulateLive(part, density, from);
    },
    onTriangulateEnd: () => actions.onTriangulateEnd(),
    onTriangulateCancel: () => actions.onTriangulateCancel(),
    onDeleteFace: () => {
      if (part !== null && faces.length > 0) actions.onDeleteFace(part, faces);
      clearFace();
    },
    onDeleteFaceClean: () => {
      if (part !== null && faces.length > 0) actions.onDeleteFaceClean(part, faces);
      clearFace();
    },
    onMeltFace: () => {
      if (part !== null && faces.length > 0) actions.onMeltFace(part, faces);
      clearFace();
      clear();
    },
    onDissolveFace: () => {
      if (part !== null && faces.length > 0) actions.onDissolveFace(part, faces);
      clearFace();
    },
    onSplitFace: () => {
      if (part === null || faces.length === 0) return;
      void actions.onSplitFace(part, faces).then((ids) => {
        clearFace();
        clear();
        if (ids.length > 0) picked(ids[0]!);
      });
    },
  };
}


