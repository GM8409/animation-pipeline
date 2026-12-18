// 圆角实时会话（draw `sh.filletState` 的宿主版）：
// draw 把基准快照 / 上一版结果存在实例对象的 `filletState` 上（只在内存、不落盘），
// 所以同一块几何、同一组目标反复拖圆角时先还原基准再重算，不会把弧点越叠越多；
// 只有别的编辑真的改了几何（指纹对不上）或换了目标，下一次拖动才以当前几何另起一炉。
//
// 这里放在宿主壳的 ref/Map 里按「素材路径:部件 + 边/面模式」存活，不塞进 zod strict 的 proto。
import type { Shape } from './edit-point-dock-model.ts';

export type FilletEdge = readonly [number, number];
export type FilletMode = 'edge' | 'face';

export interface FilletSession {
  readonly mode: FilletMode;
  /** 首次拖动前的几何快照：同会话每次都从这里重算，不叠加。 */
  readonly base: Shape;
  /** 上一次成功算出的几何指纹（`shapeSig` 口径）；与当前几何对上才复用 base。 */
  resultSig: string;
  /** 本会话见过 / 算过的指纹集合：覆盖 React 批处理时 shape prop 还没来得及追上的中间态。 */
  readonly pending: Set<string>;
  /** 面会话是面索引；边会话是基准几何上的原始边集。 */
  readonly targets: readonly number[] | readonly FilletEdge[];
  /** 边圆角：倒出来的链上新边（下一拖点中这些新边仍视为同一会话）。 */
  readonly liveEdges: readonly FilletEdge[];
  pct: number;
  segs: number;
}

export type FilletSessions = Map<string, FilletSession>;

export function filletKeyOf(scope: string, mode: FilletMode): string {
  return `${scope}|${mode}`;
}

/** 边规范化成无向 key，比较目标集时与点的顺序无关。 */
export function edgeKeyOf(edge: FilletEdge): string {
  return edge[0] < edge[1] ? `${edge[0]}-${edge[1]}` : `${edge[1]}-${edge[0]}`;
}