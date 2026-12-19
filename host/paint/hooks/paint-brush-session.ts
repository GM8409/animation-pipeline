import { useRef } from 'react';
import type { Part } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { freshPartId } from '../../../runtime/interpreters/fig-order.ts';
import { hasPaintedStroke } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import { eraserWorldRadiusOf } from '../ops/paint-brush-metrics.ts';
import type { EraseMode } from '../ops/paint-brush-metrics.ts';
import { usePaintBrush } from './usePaintBrush.ts';
import {
  applyEraseEntries,
  beginLayerErase,
  cutEditsOf,
  eraseEditsOf,
  eraseFinalsOf,
  makeEraseEntry,
  previewErase,
} from '../ops/paint-erase-drag.ts';
import type { EraseEntry } from '../ops/paint-erase-drag.ts';
import { paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { partAbilitiesOf } from '../../../runtime/interpreters/part-kind.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;
type BrushHandle = ReturnType<typeof usePaintBrush>;

/** 手绘完成时交给 `onBrushCommit` 的入参（新建 / 追加两档在这里定死）。 */
export interface BrushCommit {
  readonly id: string;
  readonly part: string | null;
  readonly strokes: readonly Stroke[];
  readonly layer?: string;
  readonly bone?: string | null;
  readonly name?: string;
}

/** 手绘会话需要的宿主回调（从 `usePaintBrushSession` 的入参拆出，供纯函数助手复用）。 */
export interface BrushSessionDeps {
  readonly found: { readonly proto: Prototype } | null;
  readonly mode: 'object' | 'edit' | 'skeleton';
  readonly part: string | null;
  readonly layer: string | null;
  readonly viewScaleRef: { readonly current: number };
  readonly commit: (input: BrushCommit) => Promise<readonly string[]>;
  readonly commitErase: (part: string, strokes: readonly Stroke[]) => Promise<boolean>;
  readonly commitEraseAll: (edits: readonly { readonly part: string; readonly strokes: readonly Stroke[] }[]) => Promise<boolean>;
  readonly commitCutAll: (edits: readonly { readonly part: string; readonly cuts: readonly Stroke[] }[]) => Promise<boolean>;
  readonly setPart: (id: string | null) => void;
}

interface DragRefs {
  readonly sessionDrag: { current: boolean };
  readonly eraseDrag: { current: Map<string, EraseEntry> | null };
}

/** 落盘当前这批：先收工具状态，提交成功后选中落点件。 */
function finishBrush(
  deps: BrushSessionDeps,
  brush: BrushHandle,
  proto: FigProto | null,
  append: Part | null,
  drag: DragRefs,
): void {
  const hasPaint = hasPaintedStroke(brush.strokes);
  if (proto === null || !hasPaint) {
    drag.sessionDrag.current = false;
    drag.eraseDrag.current = null;
    brush.reset();
    return;
  }
  const strokes = brush.strokes;
  const layer = paintLayerIdOf(proto, deps.layer) ?? append?.layer ?? proto.layers[0]?.id;
  const n = proto.parts.filter((part) => (part.name ?? '').startsWith('手绘')).length + 1;
  drag.sessionDrag.current = false;
  drag.eraseDrag.current = null;
  brush.reset();
  void deps.commit({
    id: freshPartId(new Set(proto.parts.map((part) => part.id))),
    part: append === null ? null : append.id,
    strokes,
    ...(layer === undefined ? {} : { layer }),
    ...(append === null ? { name: `手绘 ${n}` } : {}),
  }).then((ids) => {
    const first = ids[0];
    if (first !== undefined) deps.setPart(first);
  });
}

/** 橡皮一次按下 / 拖动 / 松手：编辑态落当前件，对象态扫当前图层已落盘的手绘 / 几何挂笔。 */
function eraseStep(
  deps: BrushSessionDeps,
  brush: BrushHandle,
  proto: FigProto | null,
  append: Part | null,
  drag: DragRefs,
  point: { readonly x: number; readonly y: number },
  done: boolean,
): FigProto | null | undefined {
  if (brush.eraser === 'off') return undefined;
  const scale = Math.max(deps.viewScaleRef.current, 1e-6);
  const fine = brush.eraser === 'fine';
  const opts = { fine, radius: eraserWorldRadiusOf(brush.width, scale), minHalf: 1.5 / scale, minStep: 1 / scale };
  // 先擦本批还没落盘的手绘（draw 同一顺序）；已经在擦本批时不要中途改去擦已落盘部件。
  if (drag.eraseDrag.current === null) {
    if (drag.sessionDrag.current) {
      brush.erase([point.x, point.y], done);
      if (done) {
        drag.sessionDrag.current = false;
        return null;
      }
      return undefined;
    }
    const sessionHit = brush.erase([point.x, point.y], done);
    if (sessionHit) {
      drag.sessionDrag.current = !done;
      return done ? null : undefined;
    }
    if (done) return null;
    if (append === null) {
      if (deps.mode !== 'object' || proto === null) return undefined;
      drag.eraseDrag.current = beginLayerErase(proto, deps.layer);
    } else {
      drag.eraseDrag.current = new Map([[append.id, makeEraseEntry(append)]]);
    }
  }
  const entries = drag.eraseDrag.current;
  const changed = applyEraseEntries(entries, point, opts);
  const finals = eraseFinalsOf(entries, fine);
  if (!done) return changed ? previewErase(deps.found?.proto ?? null, finals, fine) : undefined;
  drag.eraseDrag.current = null;
  if (finals.length === 0) return null;
  if (fine) {
    void deps.commitCutAll(cutEditsOf(finals));
    return null;
  }
  if (append !== null) {
    const edit = eraseEditsOf(finals)[0];
    if (edit === undefined) return null;
    void deps.commitErase(edit.part, edit.strokes).then((ok) => {
      if (ok) deps.setPart(edit.strokes.length === 0 && partAbilitiesOf(append).strokeOnly ? null : edit.part);
    });
    return null;
  }
  const edits = eraseEditsOf(finals);
  // 整次拖动一条原子编辑：一次写盘、一步撤销；擦空的手绘件由运行时删块。
  void deps.commitEraseAll(edits).then((ok) => {
    if (!ok) return;
    for (const edit of edits) {
      const part = entries.get(edit.part)?.part;
      if (edit.strokes.length === 0 && part !== undefined && partAbilitiesOf(part).strokeOnly && deps.part === edit.part) deps.setPart(null);
    }
  });
  return null;
}

/**
 * 手绘会话 + 落盘口径（M2-01/02/03）：
 * - 编辑态选中手绘 / 几何实例 → 追加到它（draw `finishPaint` 的"追加 / 绑定"）；
 * - 其余情形（对象态）→ 在图层里新建一个手绘实例；
 * - 橡皮两档：整笔删除颜料笔（一条原子 `strokeEraseAll`）；精细擦按顺序追加擦除掩码笔
 *   （`strokeCutAll`，渲染时隔离 destination-out），可以任意挖洞、啃边；
 * - 拖动状态机在 `ops/paint-erase-drag.ts`，这里只处理会话优先级、预览接线和提交；
 * - 离开手绘（点「选择」/ 切工具）时自动落盘当前这一批，不丢笔迹；橡皮擦可再擦已落盘的。
 */
export function usePaintBrushSession(deps: BrushSessionDeps): {
  readonly active: boolean;
  readonly eraseActive: boolean;
  readonly preview: Part | null;
  readonly stroke: (points: readonly (readonly [number, number])[], done: boolean) => void;
  /** 返回：`undefined` = 预览不变，`null` = 清掉预览，proto = 本帧预览替身。 */
  readonly eraseAt: (point: { readonly x: number; readonly y: number }, done: boolean) => FigProto | null | undefined;
  readonly finish: () => void;
  /** 离开手绘：有笔迹先自动保存；没笔迹只收工具状态。 */
  readonly exit: () => void;
  readonly dock: {
    readonly on: boolean;
    readonly eraser: EraseMode;
    readonly color: string;
    readonly width: number;
    readonly alpha: number;
    readonly count: number;
    readonly target: string | null;
    readonly toggle: () => void;
    readonly setEraser: (next: EraseMode) => void;
    readonly setColor: (next: string) => void;
    readonly setWidth: (next: number) => void;
    readonly setAlpha: (next: number) => void;
    readonly clear: () => void;
  };
} {
  const brush = usePaintBrush(deps.viewScaleRef);
  const proto = deps.found?.proto.engine === 'fig' ? deps.found.proto : null;
  const target = proto === null ? undefined : proto.parts.find((part) => part.id === deps.part);
  const append = deps.mode === 'edit' && target !== undefined && partAbilitiesOf(target).brushEdit ? target : null;
  // 橡皮拖拽：对象态一份 map 装整层可擦部件，编辑态只装当前件；指针事件期间只改本地快照。
  const eraseDrag = useRef<Map<string, EraseEntry> | null>(null);
  // 本批还没落盘的手绘正在被擦：即使松手那一下没再命中，也要继续按会话收尾而不是去擦已落盘部件。
  const sessionDrag = useRef(false);
  const drag: DragRefs = { sessionDrag, eraseDrag };

  return {
    active: brush.on,
    eraseActive: brush.eraser !== 'off',
    preview: brush.preview,
    stroke: (points, done) => {
      if (done) brush.end(points);
      else brush.move(points);
    },
    eraseAt: (point, done) => eraseStep(deps, brush, proto, append, drag, point, done),
    finish: () => finishBrush(deps, brush, proto, append, drag),
    exit: () => {
      if (!brush.on && brush.eraser === 'off' && brush.strokes.length === 0) return;
      finishBrush(deps, brush, proto, append, drag);
    },
    dock: {
      on: brush.on,
      eraser: brush.eraser,
      color: brush.color,
      width: brush.width,
      alpha: brush.alpha,
      count: brush.strokes.filter((item) => item.erase !== true).length,
      target: append === null ? null : (append.name ?? append.id),
      toggle: () => {
        if (brush.on) {
          finishBrush(deps, brush, proto, append, drag);
          return;
        }
        brush.setEraser('off');
        brush.toggle();
      },
      setEraser: brush.setEraser,
      setColor: brush.setColor,
      setWidth: brush.setWidth,
      setAlpha: brush.setAlpha,
      clear: brush.clear,
    },
  };
}

/** 画布那几件（PaintStage / PaintCanvas 透传）：壳里一行摊开，不占行数。 */
export function brushStageProps(session: ReturnType<typeof usePaintBrushSession>): {
  readonly brushActive: boolean;
  readonly eraseActive: boolean;
  /** 橡皮原始窗口归一粗细：画布光标圈按同一口径换算屏幕半径。 */
  readonly eraserWidth: number;
  readonly onBrushStroke: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly onErase: (point: { readonly x: number; readonly y: number }, done: boolean) => FigProto | null | undefined;
  readonly previewPart: Part | null;
} {
  return {
    brushActive: session.active,
    eraseActive: session.eraseActive,
    eraserWidth: session.dock.width,
    onBrushStroke: session.stroke,
    onErase: session.eraseAt,
    previewPart: session.preview,
  };
}

/** 创建坞那几件：画笔按钮组 + 完成。 */
export function brushDockProps(session: ReturnType<typeof usePaintBrushSession>): {
  readonly brush: ReturnType<typeof usePaintBrushSession>['dock'];
  readonly onBrushFinish: () => void;
} {
  return { brush: session.dock, onBrushFinish: session.finish };
}