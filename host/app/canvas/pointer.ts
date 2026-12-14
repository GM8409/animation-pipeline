// 剪辑页画布指针：点选 / Shift 加选 / 拖实例 / 空白框选 / 平移 / 缩放
//
// 2026-12-13：脱离绘画台三态。这里不再有 `grabBone` / `grabEnd` / `PoseDrag`：
// 骨结构编辑和拖骨属于 `host/paint`。剪辑页只命中素材实例，拖的是实例的 `at`。
import type { Box } from '../../../contract/types.ts';
import type { Stage } from '../../../runtime/render.ts';
import { clipAt, frameAt, screenBoxOf } from '../../../runtime/render.ts';
import { dispatchSession } from '../commands.ts';
import { boxSelect } from '../clip-session.ts';
import { timelineStore } from '../state.ts';
import type { Island, RenderOpts } from './island.ts';
import { toCanvasPoint } from './interact.ts';
import type { Pt } from './interact.ts';
import { DRAG_MIN_PX, dragStart, dragTo, dragPx, isDrag, worldDeltaOf } from './drag.ts';
import type { DragState } from './drag.ts';
import type { Viewport } from '../../viewport.ts';
import { panBy } from '../../viewport.ts';

/** 一个可写的槽。用结构类型而不是 React 的 `MutableRefObject`：这一层不认 React。 */
export interface Slot<T> {
  current: T;
}

const normRect = (a: Pt, b: Pt): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

export interface PointerDeps {
  readonly island: () => Island | null;
  readonly stage: Stage;
  readonly chrome: () => RenderOpts;
  readonly view: Slot<Viewport>;
  readonly pan: Slot<Pt | null>;
  readonly drag: Slot<DragState | null>;
  readonly bandStart: Slot<Pt | null>;
  readonly band: Slot<Box | null>;
  readonly commitMove: (clipId: string, ids: readonly string[], delta: { readonly dx: number; readonly dy: number }) => Promise<unknown>;
}

export interface PointerHandlers {
  readonly down: (event: PointerEvent) => void;
  readonly move: (event: PointerEvent) => void;
  readonly up: (event: PointerEvent) => void;
}

/** 抓一个指针（合成事件没有真实 pointerId，捕获会抛：抓不到也照样收 move/up）。 */
const capture = (island: Island, event: PointerEvent): void => {
  try {
    island.canvas.setPointerCapture(event.pointerId);
  } catch {
    /* 没有可捕获的指针 */
  }
};

const release = (island: Island, event: PointerEvent): void => {
  try {
    island.canvas.releasePointerCapture(event.pointerId);
  } catch {
    /* 没捕获过就没有可释放的 */
  }
};

/** 点中一个实例：Shift 只加选，其余进拖动。 */
function grabInstance(deps: PointerDeps, island: Island, event: PointerEvent, point: Pt, hit: string): void {
  const { drag } = deps;
  if (event.shiftKey) {
    // Shift 只改选中，不起拖：加选时手还在动，直接进拖动会拖错一组。
    dispatchSession({ k: 'select', id: hit, additive: true });
    return;
  }
  const before = timelineStore.get().selection;
  if (!before.shapes.includes(hit)) dispatchSession({ k: 'select', id: hit });
  // 起拖快照取"点完之后"的选中：按住一个没选中的实例，先选中它、再拖它。
  drag.current = dragStart(timelineStore.get().selection.shapes, point);
  capture(island, event);
}

function onDown(deps: PointerDeps, event: PointerEvent): void {
  const island = deps.island();
  if (island === null) return;
  // 中键（或 Alt+左键）= 平移视图：不选中、不框选，只挪画布。
  if (event.button === 1 || (event.button === 0 && event.altKey)) {
    deps.pan.current = toCanvasPoint(island.canvas, event);
    event.preventDefault();
    return;
  }
  if (event.button !== 0) return;
  const point = toCanvasPoint(island.canvas, event);
  const hit = island.hitAll(point.x, point.y)[0] ?? null;
  if (hit !== null) {
    grabInstance(deps, island, event, point, hit);
    return;
  }
  // 空白：开框选。Shift 在空白上不清空已选（加选的下一次点击才是意图）。
  deps.bandStart.current = point;
  deps.band.current = { x: point.x, y: point.y, w: 0, h: 0 };
  capture(island, event);
}

function onMove(deps: PointerDeps, event: PointerEvent): void {
  const island = deps.island();
  if (island === null) return;
  const point = toCanvasPoint(island.canvas, event);

  const held = deps.pan.current;
  if (held !== null) {
    deps.view.current = panBy(deps.view.current, point.x - held.x, point.y - held.y);
    deps.pan.current = point;
    island.render(island.t(), deps.chrome());
    return;
  }
  const dragged = deps.drag.current;
  if (dragged !== null) {
    deps.drag.current = dragTo(dragged, point);
    island.render(island.t(), deps.chrome());
    return;
  }
  const from = deps.bandStart.current;
  if (from === null) return;
  deps.band.current = normRect(from, point);
  island.render(island.t(), deps.chrome());
}

/** 松手：拖实例 / 框选，二选一；每次最多落一条 `/op`。 */
function onUp(deps: PointerDeps, event: PointerEvent): void {
  const island = deps.island();
  if (island === null) return;
  const { stage } = deps;

  if (deps.pan.current !== null) {
    deps.pan.current = null;
    return;
  }

  const dragged = deps.drag.current;
  if (dragged !== null) {
    deps.drag.current = null;
    release(island, event);
    // 先把拖影撤掉，再决定要不要落盘：写盘失败时画面不能停在"看起来已经挪了"。
    island.render(island.t(), deps.chrome());
    if (isDrag(dragged)) {
      const at = island.t();
      const frame = frameAt(stage, at);
      const depth = frame.instances.find((item) => item.id === dragged.ids[0])?.depth ?? 1;
      void deps.commitMove(clipAt(stage, at).clip.id, dragged.ids, worldDeltaOf(stage, at, dragPx(dragged), depth));
    }
    return;
  }

  const from = deps.bandStart.current;
  if (from === null) return;
  deps.bandStart.current = null;
  const rect = deps.band.current;
  deps.band.current = null;
  if (rect !== null && rect.w > DRAG_MIN_PX && rect.h > DRAG_MIN_PX) {
    selectBand(deps, island, rect);
  } else if (island.hitAll(from.x, from.y).length === 0) {
    // 原地按一下空白（没拖出框）= 清空选中，与 draw 的"点空白取消"同义。
    dispatchSession({ k: 'select.clear' });
  }
  release(island, event);
  island.render(island.t(), deps.chrome());
}

/** 框选落一次选中：一个素材一个盒子，框到盒子就选中这个实例。 */
function selectBand(deps: PointerDeps, island: Island, rect: Box): void {
  const { stage } = deps;
  const at = island.t();
  const frame = frameAt(stage, at);
  // 看不见的不算框住（`alpha <= 0.01` 与 `island.hitAll` / `pickAt` 同一条判据）。
  // 漏了这一条时，段尾那一帧会把"已经淡出、画面上根本没有"的实例框进来 —— 2026-12-16 手测撞到。
  const boxes = frame.instances
    .filter((item) => item.alpha > 0.01)
    .map((item) => ({
      id: item.id,
      box: screenBoxOf(stage, at, item.box, undefined, item.depth),
    }));
  dispatchSession({ k: 'select.box', ids: boxSelect(rect, boxes) });
}

export function createPointer(deps: PointerDeps): PointerHandlers {
  return {
    down: (event) => onDown(deps, event),
    move: (event) => onMove(deps, event),
    up: (event) => onUp(deps, event),
  };
}
