import { useRef } from 'react';
import type { Part } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { freshPartId } from '../../../runtime/interpreters/fig-order.ts';
import { shiftStrokes } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import { eraseStrokes } from '../../../runtime/interpreters/fig-stroke-cut.ts';
import { usePaintBrush } from './usePaintBrush.ts';
import type { EraseMode } from './usePaintBrush.ts';

/** 手绘完成时交给 `onBrushCommit` 的入参（新建 / 追加两档在这里定死）。 */
export interface BrushCommit {
  readonly id: string;
  readonly part: string | null;
  readonly strokes: readonly Stroke[];
  readonly layer?: string;
  readonly bone?: string | null;
  readonly name?: string;
}

/** 部件里现有的笔迹，统一换成**原型局部坐标**（手绘实例存的是盒局部，要补回盒原点）。 */
function inkOf(part: Part): readonly Stroke[] {
  const paint = part.paint;
  if (paint.type === 'paint') return shiftStrokes(paint.strokes, part.box.x, part.box.y);
  if (paint.type === 'shape') return paint.strokes ?? [];
  return [];
}

/** 擦完写回时的坐标口径：手绘实例减回盒原点，几何实例本来就是原型坐标。 */
function toStore(part: Part, strokes: readonly Stroke[]): readonly Stroke[] {
  return part.paint.type === 'paint' ? shiftStrokes(strokes, -part.box.x, -part.box.y) : strokes;
}

/**
 * 手绘会话 + 落盘口径（M2-01/02/03）：
 * - 编辑态选中手绘 / 几何实例 → 追加到它（draw `finishPaint` 的"追加 / 绑定"）；
 * - 其余情形（对象态）→ 在图层里新建一个手绘实例；
 * - 橡皮两档只改"当前这一批"：对象态改会话内存，编辑态选中件改它的笔迹（一次拖动一次落盘）。
 */
export function usePaintBrushSession(deps: {
  readonly found: { readonly proto: Prototype } | null;
  readonly mode: 'object' | 'edit' | 'skeleton';
  readonly part: string | null;
  readonly layer: string | null;
  readonly commit: (input: BrushCommit) => Promise<readonly string[]>;
  readonly commitErase: (part: string, strokes: readonly Stroke[]) => Promise<boolean>;
  readonly setPart: (id: string | null) => void;
}): {
  readonly active: boolean;
  readonly eraseActive: boolean;
  readonly preview: Part | null;
  readonly stroke: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly eraseAt: (point: { readonly x: number; readonly y: number }, done: boolean) => void;
  readonly finish: () => void;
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
  const brush = usePaintBrush();
  const proto = deps.found?.proto.engine === 'fig' ? deps.found.proto : null;
  const target = proto === null ? undefined : proto.parts.find((part) => part.id === deps.part);
  const append = deps.mode === 'edit' && target !== undefined && (target.paint.type === 'paint' || target.paint.type === 'shape') ? target : null;
  const drag = useRef<{ readonly part: Part; strokes: readonly Stroke[]; hit: boolean } | null>(null);

  const finish = (): void => {
    if (proto === null || brush.strokes.length === 0) return;
    const layer = deps.layer ?? append?.layer ?? proto.layers[0]?.id;
    const n = proto.parts.filter((part) => (part.name ?? '').startsWith('手绘')).length + 1;
    void deps.commit({
      id: freshPartId(new Set(proto.parts.map((part) => part.id))),
      part: append === null ? null : append.id,
      strokes: brush.strokes,
      ...(layer === undefined ? {} : { layer }),
      ...(append === null ? { name: `手绘 ${n}` } : {}),
    }).then((ids) => {
      const first = ids[0];
      if (first !== undefined) deps.setPart(first);
      brush.reset();
    });
  };

  /** 橡皮一次按下 / 拖动 / 松手：编辑态落当前件的笔迹，对象态落会话内存。 */
  const eraseAt = (point: { readonly x: number; readonly y: number }, done: boolean): void => {
    if (brush.eraser === 'off') return;
    if (append === null) {
      brush.erase([point.x, point.y]);
      return;
    }
    if (drag.current === null) drag.current = { part: append, strokes: inkOf(append), hit: false };
    const out = eraseStrokes(drag.current.strokes, [point.x, point.y], Math.max(2, brush.width), brush.eraser === 'fine');
    if (out.hit) drag.current = { ...drag.current, strokes: out.strokes, hit: true };
    if (!done) return;
    const final = drag.current;
    drag.current = null;
    if (!final.hit) return;
    const after = toStore(final.part, final.strokes);
    void deps.commitErase(final.part.id, after).then((ok) => {
      if (ok) deps.setPart(after.length === 0 && final.part.paint.type === 'paint' ? null : final.part.id);
    });
  };

  return {
    active: brush.on,
    eraseActive: brush.eraser !== 'off',
    preview: brush.preview,
    stroke: (points, done) => {
      if (done) brush.end(points);
      else brush.move(points);
    },
    eraseAt,
    finish,
    dock: {
      on: brush.on,
      eraser: brush.eraser,
      color: brush.color,
      width: brush.width,
      alpha: brush.alpha,
      count: brush.strokes.length,
      target: append === null ? null : (append.name ?? append.id),
      toggle: brush.toggle,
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
  readonly onBrushStroke: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly onErase: (point: { readonly x: number; readonly y: number }, done: boolean) => void;
  readonly previewPart: Part | null;
} {
  return { brushActive: session.active, eraseActive: session.eraseActive, onBrushStroke: session.stroke, onErase: session.eraseAt, previewPart: session.preview };
}

/** 创建坞那几件：画笔按钮组 + 完成。 */
export function brushDockProps(session: ReturnType<typeof usePaintBrushSession>): {
  readonly brush: ReturnType<typeof usePaintBrushSession>['dock'];
  readonly onBrushFinish: () => void;
} {
  return { brush: session.dock, onBrushFinish: session.finish };
}
