import { useRef } from 'react';
import type { Part } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { editBoneOf } from '../../../runtime/bones.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;
import { freshPartId } from '../../../runtime/interpreters/fig-order.ts';
import { paintedStrokes, shiftStrokes } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import { strokeNear } from '../../../runtime/interpreters/fig-stroke-cut.ts';
import { eraserWorldRadiusOf, usePaintBrush } from './usePaintBrush.ts';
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

/** 部件里现有的全部操作（颜料笔 + 擦除掩码），统一换成**原型局部坐标**（手绘实例存的是盒局部，要补回盒原点）。 */
function inkOf(part: Part): readonly Stroke[] {
  const paint = part.paint;
  if (paint.type === 'paint') return shiftStrokes(paint.strokes, part.box.x, part.box.y);
  if (paint.type === 'shape') return paint.strokes ?? [];
  return [];
}

/** 世界（原型）指针 → 部件未自转的笔迹坐标：自转绕 pivot 转，命中也要反着转回来。 */
function pointInPart(part: Part, point: { readonly x: number; readonly y: number }): readonly [number, number] {
  const rot = part.rot ?? 0;
  if (rot === 0) return [point.x, point.y];
  const [cx, cy] = part.pivot ?? [part.box.x + part.box.w / 2, part.box.y + part.box.h / 2];
  const rad = (-rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - cx;
  const dy = point.y - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

interface EraseEntry {
  readonly part: Part;
  /** 拖动开始时该部件全部操作的快照（原型坐标，供精细橡皮命中与预览）。 */
  readonly ops: readonly Stroke[];
  /** 整笔橡皮：擦掉若干颜料笔后剩余的操作（擦除掩码保留）。 */
  readonly remaining: readonly Stroke[];
  /** 精细橡皮：本次拖动在该件上追加的擦除掩码笔。 */
  readonly cuts: readonly Stroke[];
  readonly hit: boolean;
  readonly active: boolean;
}

function makeEntry(part: Part): EraseEntry {
  const ops = inkOf(part);
  return { part, ops, remaining: ops, cuts: [], hit: false, active: false };
}

function applyWhole(entry: EraseEntry, local: readonly [number, number], radius: number, minHalf: number): { entry: EraseEntry; changed: boolean } {
  if (!entry.remaining.some((stroke) => stroke.erase !== true)) return { entry, changed: false };
  const kept = entry.remaining.filter((stroke) => stroke.erase === true || !strokeNear(stroke, local, radius, minHalf));
  if (kept.length === entry.remaining.length) return { entry, changed: false };
  return { entry: { ...entry, remaining: kept, hit: true }, changed: true };
}

function applyFine(entry: EraseEntry, local: readonly [number, number], radius: number): { entry: EraseEntry; changed: boolean } {
  if (!entry.active) {
    const painted = paintedStrokes(entry.ops);
    if (painted.length === 0) return { entry, changed: false };
    if (!painted.some((stroke) => strokeNear(stroke, local, radius, 0))) return { entry, changed: false };
    const cut: Stroke = {
      color: '#000000',
      width: radius * 2,
      erase: true,
      points: [[local[0], local[1]], [local[0], local[1]]],
    };
    return { entry: { ...entry, cuts: [cut], active: true }, changed: true };
  }
  const cut = entry.cuts[entry.cuts.length - 1];
  if (cut === undefined) return { entry, changed: false };
  const last = cut.points[cut.points.length - 1]!;
  if (Math.abs(last[0] - local[0]) <= 1e-6 && Math.abs(last[1] - local[1]) <= 1e-6) return { entry, changed: false };
  const next: Stroke = { ...cut, points: [...cut.points, [local[0], local[1]]] };
  return { entry: { ...entry, cuts: [...entry.cuts.slice(0, -1), next] }, changed: true };
}

/**
 * 手绘会话 + 落盘口径（M2-01/02/03）：
 * - 编辑态选中手绘 / 几何实例 → 追加到它（draw `finishPaint` 的"追加 / 绑定"）；
 * - 其余情形（对象态）→ 在图层里新建一个手绘实例；
 * - 橡皮两档：整笔删除颜料笔（一条原子 `strokeEraseAll`）；精细擦按顺序追加擦除掩码笔
 *   （`strokeCutAll`，渲染时隔离 destination-out），可以任意挖洞、啃边；
 * - 拖动期间只回一份预览 proto（画布走 overrideRef 绘出，不逐帧写盘）；
 *   松手才提交：编辑态一步草稿，对象态一条原子编辑（一步撤销）。
 * - 离开手绘（点「选择」/ 切工具）时自动落盘当前这一批，不丢笔迹；橡皮擦可再擦已落盘的。
 */
export function usePaintBrushSession(deps: {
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
}): {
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
  const append = deps.mode === 'edit' && target !== undefined && (target.paint.type === 'paint' || target.paint.type === 'shape') ? target : null;
  const drag = useRef<EraseEntry | null>(null);
  // 对象态橡皮：一次拖动可能扫过多个已落盘部件；按件累积，拖动期间只做本地预览。
  const objectDrag = useRef<Map<string, EraseEntry> | null>(null);
  // 本批还没落盘的手绘正在被擦：即使松手那一下没再命中，也要继续按会话收尾而不是去擦已落盘部件。
  const sessionDrag = useRef(false);

  /** 落盘当前这批：先收工具状态，提交成功后选中落点件。 */
  const finish = (): void => {
    const hasPaint = paintedStrokes(brush.strokes).length > 0;
    if (proto === null || !hasPaint) {
      sessionDrag.current = false;
      brush.reset();
      return;
    }
    const strokes = brush.strokes;
    const layer = deps.layer ?? append?.layer ?? proto.layers[0]?.id;
    const n = proto.parts.filter((part) => (part.name ?? '').startsWith('手绘')).length + 1;
    sessionDrag.current = false;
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
  };

  const exit = (): void => {
    if (!brush.on && brush.eraser === 'off' && brush.strokes.length === 0) return;
    finish();
  };

  /** 把当前拖动累积的擦除掩码拼成预览 proto：交给画布 overrideRef，不写盘也不进草稿。 */
  const previewCutOf = (base: Prototype | null, edits: readonly { readonly part: string; readonly cuts: readonly Stroke[] }[]): FigProto | null | undefined => {
    if (base === null || edits.length === 0) return undefined;
    const out = editBoneOf(base, { k: 'strokeCutAll', edits });
    return out === null || out.proto.engine !== 'fig' ? undefined : out.proto;
  };

  const previewEraseOf = (base: Prototype | null, edits: readonly { readonly part: string; readonly strokes: readonly Stroke[] }[]): FigProto | null | undefined => {
    if (base === null || edits.length === 0) return undefined;
    const out = editBoneOf(base, { k: 'strokeEraseAll', edits });
    return out === null || out.proto.engine !== 'fig' ? undefined : out.proto;
  };

  const eraseEditsOf = (entries: readonly EraseEntry[]): { readonly part: string; readonly strokes: readonly Stroke[] }[] =>
    entries.map((entry) => ({
      part: entry.part.id,
      strokes: paintedStrokes(entry.remaining).length === 0 ? [] : entry.remaining,
    }));

  /** 对象态第一次按下时把当前图层可擦部件的笔迹缓存起来：拖动中不再逐帧 shift 全量数组。 */
  const beginObjectDrag = (): Map<string, EraseEntry> => {
    const map = new Map<string, EraseEntry>();
    if (proto === null) return map;
    const currentLayer = deps.layer ?? proto.layers[0]?.id;
    for (const part of proto.parts) {
      if (part.paint.type !== 'paint' && part.paint.type !== 'shape') continue;
      if (part.visible === false) continue;
      if ((part.layer ?? proto.layers[0]?.id) !== currentLayer) continue;
      if (paintedStrokes(inkOf(part)).length === 0) continue;
      map.set(part.id, makeEntry(part));
    }
    return map;
  };

  /** 橡皮一次按下 / 拖动 / 松手：编辑态落当前件，对象态扫当前图层已落盘的手绘 / 几何挂笔。 */
  const eraseAt = (point: { readonly x: number; readonly y: number }, done: boolean): FigProto | null | undefined => {
    if (brush.eraser === 'off') return undefined;
    const scale = Math.max(deps.viewScaleRef.current, 1e-6);
    const radius = eraserWorldRadiusOf(brush.width, scale);
    const minHalf = 1.5 / scale;
    const fine = brush.eraser === 'fine';
    const partDragging = objectDrag.current !== null || drag.current !== null;
    // 先擦本批还没落盘的手绘（draw 同一顺序）；已经在擦本批时不要中途改去擦已落盘部件。
    if (!partDragging) {
      if (sessionDrag.current) {
        brush.erase([point.x, point.y], done);
        if (done) {
          sessionDrag.current = false;
          return null;
        }
        return undefined;
      }
      const sessionHit = brush.erase([point.x, point.y], done);
      if (sessionHit) {
        sessionDrag.current = !done;
        return done ? null : undefined;
      }
      if (done) return null;
    }
    if (append === null) {
      if (deps.mode !== 'object' || proto === null) return undefined;
      if (objectDrag.current === null) objectDrag.current = beginObjectDrag();
      const dragMap = objectDrag.current;
      let changed = false;
      for (const [id, entry] of dragMap) {
        if (!entry.active && paintedStrokes(entry.ops).length === 0) continue;
        if (!fine && !entry.remaining.some((stroke) => stroke.erase !== true)) continue;
        const local = pointInPart(entry.part, point);
        const out = fine ? applyFine(entry, local, radius) : applyWhole(entry, local, radius, minHalf);
        if (!out.changed) continue;
        dragMap.set(id, out.entry);
        changed = true;
      }
      const finals = [...dragMap.values()].filter((entry) => (fine ? entry.cuts.length > 0 : entry.hit));
      if (!done) {
        if (finals.length === 0) return undefined;
        if (!changed) return undefined;
        return fine
          ? previewCutOf(deps.found?.proto ?? null, finals.map((entry) => ({ part: entry.part.id, cuts: entry.cuts })))
          : previewEraseOf(deps.found?.proto ?? null, eraseEditsOf(finals));
      }
      objectDrag.current = null;
      if (finals.length === 0) return null;
      if (fine) {
        void deps.commitCutAll(finals.map((entry) => ({ part: entry.part.id, cuts: entry.cuts })));
        return null;
      }
      const edits = eraseEditsOf(finals);
      // 整次拖动一条原子编辑：一次写盘、一步撤销；擦空的手绘件由运行时删块。
      void deps.commitEraseAll(edits).then((ok) => {
        if (!ok) return;
        for (const edit of edits) {
          const part = finals.find((entry) => entry.part.id === edit.part)?.part;
          if (edit.strokes.length === 0 && part?.paint.type === 'paint' && deps.part === edit.part) deps.setPart(null);
        }
      });
      return null;
    }
    if (drag.current === null) drag.current = makeEntry(append);
    let entry = drag.current;
    const local = pointInPart(append, point);
    if (fine ? entry.active || paintedStrokes(entry.ops).length > 0 : entry.remaining.some((stroke) => stroke.erase !== true)) {
      const out = fine ? applyFine(entry, local, radius) : applyWhole(entry, local, radius, minHalf);
      if (out.changed) {
        entry = out.entry;
        drag.current = entry;
      }
    }
    if (!done) {
      if (fine) return entry.cuts.length > 0 ? previewCutOf(deps.found?.proto ?? null, [{ part: append.id, cuts: entry.cuts }]) : undefined;
      return entry.hit ? previewEraseOf(deps.found?.proto ?? null, eraseEditsOf([entry])) : undefined;
    }
    drag.current = null;
    if (fine) {
      if (entry.cuts.length === 0) return null;
      void deps.commitCutAll([{ part: append.id, cuts: entry.cuts }]);
      return null;
    }
    if (!entry.hit) return null;
    const remaining = paintedStrokes(entry.remaining).length === 0 ? [] : entry.remaining;
    void deps.commitErase(append.id, remaining).then((ok) => {
      if (ok) deps.setPart(remaining.length === 0 && append.paint.type === 'paint' ? null : append.id);
    });
    return null;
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
    exit,
    dock: {
      on: brush.on,
      eraser: brush.eraser,
      color: brush.color,
      width: brush.width,
      alpha: brush.alpha,
      count: paintedStrokes(brush.strokes).length,
      target: append === null ? null : (append.name ?? append.id),
      toggle: () => {
        if (brush.on) exit();
        else {
          brush.setEraser('off');
          brush.toggle();
        }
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