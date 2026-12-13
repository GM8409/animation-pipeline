import type { Part } from '../../contract/schema/fig.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { freshPartId } from '../../runtime/interpreters/fig-order.ts';
import type { Stroke } from '../../runtime/interpreters/fig-strokes.ts';
import { usePaintBrush } from './usePaintBrush.ts';

/** 手绘完成时交给 `onBrushCommit` 的入参（新建 / 追加两档在这里定死）。 */
export interface BrushCommit {
  readonly id: string;
  readonly part: string | null;
  readonly strokes: readonly Stroke[];
  readonly layer?: string;
  readonly bone?: string | null;
  readonly name?: string;
}

/**
 * 手绘会话 + 落盘口径（M2-01/02）：
 * - 编辑态选中手绘 / 几何实例 → 追加到它（draw `finishPaint` 的"追加 / 绑定"）；
 * - 其余情形（对象态）→ 在图层里新建一个手绘实例。
 *
 * 笔迹进会话时是原型局部坐标；追加到手绘实例时由 `appendStrokes` 换算到盒局部，
 * 造型 / 渲染都只有这一条坐标链。
 */
export function usePaintBrushSession(deps: {
  readonly found: { readonly proto: Prototype } | null;
  readonly mode: 'object' | 'edit' | 'skeleton';
  readonly part: string | null;
  readonly layer: string | null;
  readonly commit: (input: BrushCommit) => Promise<readonly string[]>;
  readonly setPart: (id: string | null) => void;
}): {
  readonly active: boolean;
  readonly preview: Part | null;
  readonly stroke: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly finish: () => void;
  readonly dock: {
    readonly on: boolean;
    readonly color: string;
    readonly width: number;
    readonly alpha: number;
    readonly count: number;
    readonly target: string | null;
    readonly toggle: () => void;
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
  return {
    active: brush.on,
    preview: brush.preview,
    stroke: (points, done) => {
      if (done) brush.end(points);
      else brush.move(points);
    },
    finish,
    dock: {
      on: brush.on,
      color: brush.color,
      width: brush.width,
      alpha: brush.alpha,
      count: brush.strokes.length,
      target: append === null ? null : (append.name ?? append.id),
      toggle: brush.toggle,
      setColor: brush.setColor,
      setWidth: brush.setWidth,
      setAlpha: brush.setAlpha,
      clear: brush.clear,
    },
  };
}

/** 画布那三件（PaintStage / PaintCanvas 透传）：壳里一行摊开，不占行数。 */
export function brushStageProps(session: ReturnType<typeof usePaintBrushSession>): {
  readonly brushActive: boolean;
  readonly onBrushStroke: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly previewPart: Part | null;
} {
  return { brushActive: session.active, onBrushStroke: session.stroke, previewPart: session.preview };
}

/** 创建坞那两件：画笔按钮组 + 完成。 */
export function brushDockProps(session: ReturnType<typeof usePaintBrushSession>): {
  readonly brush: ReturnType<typeof usePaintBrushSession>['dock'];
  readonly onBrushFinish: () => void;
} {
  return { brush: session.dock, onBrushFinish: session.finish };
}
