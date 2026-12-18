// 行为轨的拖拽会话（从 `BehaviorTrack.tsx` 拆出来的，2026-12-15）。
//
// 拆的理由是尺寸门禁：组件一个函数 99 行顶破 80 的硬线。而拖拽这一段本来就是"纯算术 + DOM
// 上的一小把字段"，跟 React 无关——搬出来之后，组件只剩"把会话挂到指针事件上"。
//
// 会话存在**元素的 `dataset`** 里而不是组件状态里：这是轨能复用到摄像区的前提
// （组件一旦存"正在拖哪一块"，复用那天就得把这套状态再拆一次）。
import type { DragCommand } from '../../commands';
import round4 from '../../../runtime/round';
import type { Secs } from '../../../contract/types';

export interface TrackBehavior {
  readonly bid: string;
  readonly action: string;
  readonly at: Secs;
  readonly dur: Secs;
}

export type DragMode = 'body' | 'edge';

/** 鼠标出了行为轨道带之后块"脱轨"的位移：横向照旧由 at 决定，纵向 1:1 跟手。 */
export interface DragVisual {
  readonly detached: boolean;
  readonly dy: number;
}

/** 时长下限：拖到 0 或负数没有意义（schema 也要求 > 0）。 */
export const MIN_DUR = 0.05;

/**
 * 起拖：把起点与基线写进 dataset（同一元素上重复按也不会串，每次都重写）。
 *
 * **键名一律带 `drag` 前缀**：`dataset.bid` 写的就是 `data-bid`，而块上的 `data-bid` 是 React
 * 管的、`track-session` 靠它认出"点在块上"；`clearDrag` 一 `delete` 就把 React 的属性抹掉了，
 * 之后再点这块会被当成点空白、播放头跟着乱跳（2026-12-15 手测抓到的）。
 */
export function beginDrag(handle: HTMLElement, behavior: TrackBehavior, mode: DragMode, clientX: number, clientY = 0): void {
  handle.dataset.dragMode = mode;
  handle.dataset.dragStartX = String(clientX);
  handle.dataset.dragStartY = String(clientY);
  handle.dataset.dragBaseAt = String(behavior.at);
  handle.dataset.dragBaseDur = String(behavior.dur);
  handle.dataset.dragBid = behavior.bid;
}

export interface Session {
  readonly mode: DragMode;
  readonly startX: number;
  readonly startY: number;
  readonly baseAt: number;
  readonly baseDur: number;
  readonly bid: string;
}

const num = (value: string | undefined): number | null => (value === undefined ? null : Number(value));

/** 读会话：字段缺一个就当"没在拖"（指针捕获丢了的兜底）。 */
export function readDrag(handle: HTMLElement): Session | null {
  const startX = num(handle.dataset.dragStartX);
  const startY = num(handle.dataset.dragStartY);
  const baseAt = num(handle.dataset.dragBaseAt);
  const baseDur = num(handle.dataset.dragBaseDur);
  const bid = handle.dataset.dragBid;
  const mode = handle.dataset.dragMode;
  if (startX === null || startY === null || baseAt === null || baseDur === null || bid === undefined) return null;
  if (mode !== 'body' && mode !== 'edge') return null;
  return { mode, startX, startY, baseAt, baseDur, bid };
}

export function clearDrag(handle: HTMLElement): void {
  delete handle.dataset.dragMode;
  delete handle.dataset.dragStartX;
  delete handle.dataset.dragStartY;
  delete handle.dataset.dragBaseAt;
  delete handle.dataset.dragBaseDur;
  delete handle.dataset.dragBid;
}

/** 脱轨判定：鼠标离开块原来所在的轨道行（`.behavior-lane` 的 26px 纵向区间）才脱轨；拖右缘永不脱轨。 */
export function visualOfDrag(session: Session, handle: HTMLElement, clientY: number): DragVisual | null {
  if (session.mode !== 'body') return null;
  const lane = handle.closest<HTMLElement>('.behavior-lane');
  if (lane === null) return null;
  const rect = lane.getBoundingClientRect();
  if (clientY >= rect.top && clientY <= rect.bottom) return { detached: false, dy: 0 };
  return { detached: true, dy: clientY - session.startY };
}

/**
 * 由位移算出这次拖拽要发的命令。
 *
 * - 拖右端 → `drag.edge`（改 `dur`，`at` 不动）；
 * - 拖块身 → `drag.move`（改 `at`，`dur` 不动）；位移不足 3px 视为点击，不发命令
 *   （否则"点一下选中"会附带一次 at 微调写盘，白占一层撤销）。
 */
export function commandOf(session: Session, clientX: number, pxPerSec: number, minDur = MIN_DUR): DragCommand | null {
  const dx = (clientX - session.startX) / pxPerSec;
  if (session.mode === 'edge') return { type: 'drag.edge', bid: session.bid, dur: round4(Math.max(minDur, session.baseDur + dx)) };
  if (Math.abs(dx) * pxPerSec <= 3) return null;
  return { type: 'drag.move', bid: session.bid, at: round4(Math.max(0, session.baseAt + dx)) };
}

/** 预览：只改块的内联样式，让块跟着手指走（不经过 React，数据一变由调用方重画）。 */
export function applyPreview(handle: HTMLElement, command: DragCommand, pxPerSec: number): void {
  const block = handle.closest<HTMLElement>('.behavior-block');
  if (block === null) return;
  if (command.type === 'drag.edge') block.style.width = `${command.dur * pxPerSec}px`;
  else block.style.left = `${command.at * pxPerSec}px`;
}