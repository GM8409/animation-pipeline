// `EditPointDock` 的类型与纯函数（P2：从组件文件搬出，函数体只剩"挑块 + 排版"）。
//
// 这里的三个纯函数都是"读几何、说人话"：
//   `shapeSig`      点集指纹（坐标收 4 位）——判实时会话是否还在同一份几何上
//   `editSummaryOf` 一行摘要（名字 / 点数 / 面数 / 选中了第几个）
//   `editHintOf`    底部的操作提示（含"当前加点方式"的话术）
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';
import type { FilletSessions } from './fillet-session.ts';

export type Shape = Extract<Extract<Prototype, { engine: 'fig' }>['parts'][number]['paint'], { type: 'shape' }>;

/** 边细分动作：from 非空 = 先还原基准快照再按 n 重刷。 */
export type PaintSubdivide = (edges: readonly (readonly [number, number])[], n: number, from?: Shape) => void;

/** 圆角动作：`used` 让组件告诉回调"这次实际用的是哪组边 / 面"（会话中选中已被清空）。 */
export type FilletRun = (
  pct: number,
  segs: number,
  from?: Shape,
  used?: { edges?: readonly (readonly [number, number])[]; faces?: readonly number[] },
) => void;

/** 引力场（M2-04）：开关与半径（2–40%）；只在点态、几何实例时给。 */
export type PaintField = { readonly on: boolean; readonly r: number; readonly toggle: () => void; readonly setR: (next: number) => void };

export type EditPointDockProps = {
  readonly field?: PaintField | null;
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string | null;
  readonly point: number | null;
  readonly point2?: number | null;
  /** 多选点全集（框选可超两点）；缺省退回 point / point2。 */
  readonly points?: readonly number[];
  readonly editSub: PaintEditSub;
  readonly edges?: readonly (readonly [number, number])[];
  readonly faces?: readonly number[];
  readonly addMode: PaintAddMode | null;
  readonly onAddMode: (next: PaintAddMode | null) => void;
  readonly onConnect?: (a: number, b: number) => void;
  /** 删除选中点（单点 / 两点）：剩余点数不足 2 时按钮禁用并提示直接删整件。 */
  readonly onDeletePoints?: (indices: readonly number[]) => void;
  /** 选中边围成闭合环 → 从面上减掉（挖洞 / 切缺口）。 */
  readonly onHoleCut?: () => void;
  /** 边细分（M1-01）：给 from 表示先还原这份基准快照，再按新段数重刷。 */
  readonly onSubdivide?: PaintSubdivide;
  /** 细分实时会话：点「细分边」按默认段数立刻分，改段数从 `from` 基准重算。 */
  readonly onSubdivideLive?: PaintSubdivide;
  /** 「应用」：结束细分实时会话（结果保留）。 */
  readonly onSubdivideEnd?: () => void;
  /** 「取消」：放弃细分实时会话，草稿还原到点「细分边」之前。 */
  readonly onSubdivideCancel?: () => void;
  /** 从选中独立边围面（M1-02）：只吃 wire 边。 */
  readonly onFillEdges?: () => void;
  /** 融并选中边（M1-03）：两侧面沿边合并；边界边按删边。 */
  readonly onDissolveEdges?: () => void;
  /** 删除选中边（draw「删除边」，与「删边端点」「融并边」并列）。 */
  readonly onDeleteEdge?: () => void;
  /** 删边 + 两端点（M1-04）：一起硬删、不修环。 */
  readonly onEdgePointsDelete?: () => void;
  /** 边圆角（M1-05）：`from` 是本次会话的基准快照，滑块每变一次从它重算。 */
  readonly onFilletEdges?: (edges: readonly (readonly [number, number])[], pct: number, segs: number, from?: Shape) => void;
  /** 面圆角（M1-06）：对选中面的外环 + 洞环内收插点。 */
  readonly onFilletFaces?: (faces: readonly number[], pct: number, segs: number, from?: Shape) => void;
  /** 「应用」：结束本次实时会话，下一次改动另起一步（可以接着加第二刀）。 */
  readonly onFilletEnd?: () => void;
  /** 「取消」：放弃本次实时会话，草稿还原到进子面板之前。 */
  readonly onFilletCancel?: () => void;
  /** 恢复 / 清空边选择（子面板取消后把进入时的选择还回去）。 */
  readonly onEdgesChange?: (edges: readonly (readonly [number, number])[]) => void;
  /** 圆角实时会话存储（由台面壳按素材/部件持有，组件卸载后仍能复用基准快照）。 */
  readonly filletSessions?: FilletSessions;
  /** 删面（draw「删除整面」）：只删面，边全留成 wire。 */
  readonly onDeleteFace?: () => void;
  /** 删面清边（draw「删面清边」）：面 + 专属边一起清，公共边与已有 wire 保留。 */
  readonly onDeleteFaceClean?: () => void;
  /** 消融面（draw「消融面」）：删面清边 + 收走只剩它用的点。 */
  readonly onMeltFace?: () => void;
  /** 融并面（draw「融并面」）：选中面之间的公共边化掉，合成一个面。 */
  readonly onDissolveFace?: () => void;
  /** 拆出选中面（draw「拆出选中面」）：面连同点复制成新部件，源部件消融这几面。 */
  readonly onSplitFace?: () => void;
  /** 面能力 · 参考图纹理：当前件已有静息纹理；refReady 决定提取入口是否可点。 */
  readonly texture?: Shape['texture'] | null;
  readonly refReady?: boolean;
  readonly onExtractTexture?: () => void;
  readonly onClearTexture?: () => void;
  /** 面 · 三角化：按 density 生成 / 重建三角面；`from` 是进入面板时的基准。 */
  readonly onTriangulateLive?: (density: number, from?: Shape) => Promise<boolean> | void;
  readonly onTriangulateEnd?: () => void;
  readonly onTriangulateCancel?: () => void;
};

/** 几何指纹（点集 + 环 + 线，坐标收 4 位）：判断实时会话是否还在同一份几何上。 */
export const shapeSig = (shape: Shape): string =>
  JSON.stringify({
    p: (shape.points ?? []).map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]),
    f: shape.faces ?? [],
    w: shape.wires ?? [],
  });

/** 选中边里是否至少有一个角（两条不同的相邻边共享端点）——圆角至少要有两条临近边才可倒角。 */
export function hasEdgeCorner(edges: readonly (readonly [number, number])[]): boolean {
  const keyOf = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
  for (let i = 0; i < edges.length; i += 1) {
    const [a, b] = edges[i]!;
    const keyI = keyOf(a, b);
    for (let j = i + 1; j < edges.length; j += 1) {
      const [c, d] = edges[j]!;
      if (keyOf(c, d) === keyI) continue;
      if (a === c || a === d || b === c || b === d) return true;
    }
  }
  return false;
}

/** 状态行下面那句摘要：名字 / 点数 / 面数 + 当前选中项的读法（draw 的 `#pointInfo`）。 */
export function editSummaryOf(args: {
  readonly name: string;
  readonly count: number;
  readonly faceTotal: number;
  readonly editSub: PaintEditSub;
  readonly point: number | null;
  readonly point2: number | null;
  readonly points?: readonly number[];
  readonly edges: readonly (readonly [number, number])[];
  readonly faces: readonly number[];
}): string {
  const { name, count, faceTotal, editSub, point, point2, points, edges, faces } = args;
  const picked = [...new Set(points ?? [point, point2].filter((item): item is number => item !== null))];
  const pointText = editSub !== 'point' || picked.length === 0
    ? ''
    : picked.length === 1
      ? `，第 ${picked[0]! + 1} 个点`
      : picked.length === 2
        ? `，第 ${picked[0]! + 1} 个点 + 第 ${picked[1]! + 1} 个点（Shift）`
        : `，已选 ${picked.length} 个点`;
  return [
    `${name}：${count} 个点 · ${faceTotal} 个面`,
    pointText,
    editSub === 'edge' && edges.length > 0 ? `（${edges.map(([a, b]) => `${a}-${b}`).join(' / ')}）` : '',
    editSub === 'face' && faces.length > 0 ? `，第 ${faces.map((i) => i + 1).join(' / ')} 个面` : '',
  ].join('');
}

/** 底部提示：选了加点方式就说那一句，否则说当前子态的鼠标约定。 */
export function editHintOf(editSub: PaintEditSub, addMode: PaintAddMode | null): string {
  if (addMode === 'inside') return '面内加点：在面内部（洞外）点一下，落一个孤立点；再切「点」拖它。';
  if (addMode === 'mid') return '增加中点：靠近边点一下，在两端中点加一个点。';
  if (addMode === 'free') return '自由加点：靠近边点一下，在点击处加一个点。';
  if (editSub === 'point') return '拖点移动；Shift 点第二个点后可「连接两点」；空处左键拖框可多选；双击边加中点；Delete 删选中点。';
  if (editSub === 'edge') {
    return '点边选中，Shift 加减选，空处左键拖框可多选；选中边后点「加圆角」或「细分边」打开对应子面板，应用或取消后回到这里（圆角至少选两条相邻的边、也就是至少有一个角才可加；细分均分 2–32 段）；独立边围成环后可「从选中边建面」；「融并边」把选中边化掉（两侧面合并，边界边=删边）；「删边+端点」连点一起删；围成闭合环后可「删除内面」挖洞；Delete 删边（面退成 wire）。';
  }
  return '点面内选中，Shift 加减选，空处左键拖框可多选；Delete 只删面，边界留成 wire。';
}
