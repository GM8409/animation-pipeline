// PAINTLAB 手绘注入：参数取自画笔坞同一套 state（颜色 / 粗细 / 浓度），写盘走同一 `onBrushCommit`
// （新建/追加判定、盒重算、撤销步、落点选中都与坞里「完成」一致），只是不模拟鼠标轨迹。
import { freshPartId } from '../../../runtime/interpreters/fig-order.ts';
import { hasPaintedStroke } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Part } from '../../../contract/fig-types.ts';
import { BRUSH_WIDTH_MAX, BRUSH_WIDTH_MIN, brushWorldWidthOf } from '../ops/paint-brush-metrics.ts';
import type { PaintState } from '../hooks/usePaintState.ts';
import type { PaintLab, PaintLabBrush, PaintStrokeInput, PaintStrokeOptions } from '../paint-lab.ts';
import { figProtoOf, type FigProto } from './paint-lab-snapshot.ts';
import { paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { partAbilitiesOf } from '../../../runtime/interpreters/part-kind.ts';

type StrokeOrLine = readonly (readonly [number, number])[] | PaintStrokeInput;

const clampWidth = (value: number): number => Math.min(BRUSH_WIDTH_MAX, Math.max(BRUSH_WIDTH_MIN, value));
const isStrokeInput = (input: StrokeOrLine): input is PaintStrokeInput => !Array.isArray(input);
const appendable = (candidate: Part | undefined): candidate is Part =>
  candidate !== undefined && partAbilitiesOf(candidate).brushEdit;

/** 落点判定：显式 part 优先；缺省复刻画笔坞 `append` 口径（仅编辑态选中 paint/shape 才追加）。 */
function resolveTarget(
  paint: PaintState,
  proto: FigProto,
  override: string | null | undefined,
): { part: string | null; append: Part | null } | null {
  if (override === undefined) {
    const current = proto.parts.find((item) => item.id === paint.part);
    const append = paint.mode === 'edit' && appendable(current) ? current : null;
    return { part: append === null ? null : append.id, append };
  }
  if (override === null) return { part: null, append: null };
  const target = proto.parts.find((item) => item.id === override);
  return appendable(target) ? { part: target.id, append: target } : null;
}

function makeStroke(
  paint: PaintState,
  widthNow: number,
  input: StrokeOrLine,
  base: PaintStrokeOptions,
): Stroke | null {
  const points = isStrokeInput(input) ? input.points : input;
  if (points.length < 2) return null;
  const opts = isStrokeInput(input) ? input : base;
  const width = clampWidth(opts.width ?? base.width ?? widthNow);
  const alpha = opts.alpha ?? base.alpha ?? paint.brush.dock.alpha;
  const color = opts.color ?? base.color ?? paint.brush.dock.color;
  const erase = isStrokeInput(input) && input.erase === true;
  return {
    color,
    width: brushWorldWidthOf(width, paint.nudge.scaleRef.current ?? 1),
    points: points.map(([x, y]): [number, number] => [x, y]),
    ...(alpha === 1 ? {} : { alpha }),
    ...(erase ? { erase: true } : {}),
  };
}

async function commitStrokes(
  paint: PaintState,
  inputs: readonly StrokeOrLine[],
  options?: PaintStrokeOptions,
): Promise<string | null> {
  const proto = figProtoOf(paint);
  if (proto === null || inputs.length === 0) return null;
  const target = resolveTarget(paint, proto, options?.part);
  if (target === null) return null;
  const strokes = inputs
    .map((input) => makeStroke(paint, paint.brush.dock.width, input, options ?? {}))
    .filter((stroke): stroke is Stroke => stroke !== null);
  if (!hasPaintedStroke(strokes)) return null;
  const layer = options?.layer ?? paintLayerIdOf(proto, paint.layer ?? target.append?.layer) ?? proto.layers[0]?.id;
  const n = proto.parts.filter((item) => (item.name ?? '').startsWith('手绘')).length + 1;
  const id = options?.id ?? freshPartId(new Set(proto.parts.map((item) => item.id)));
  const ids = await paint.actions.onBrushCommit({
    id,
    part: target.part,
    strokes,
    ...(layer === undefined ? {} : { layer }),
    ...(target.append === null ? { name: options?.name ?? `手绘 ${n}` } : {}),
  });
  const first = ids[0] ?? null;
  if (first !== null) paint.setPart(first);
  return first;
}

export function brushOps(paint: PaintState): Pick<
  PaintLab, 'brush' | 'setBrush' | 'brushToggle' | 'paintStrokes' | 'paintStroke'
> {
  const dock = paint.brush.dock;
  const snapshot = (): PaintLabBrush => ({
    on: paint.brush.active,
    eraser: dock.eraser,
    color: dock.color,
    width: dock.width,
    alpha: dock.alpha,
    count: dock.count,
    target: dock.target,
  });
  return {
    brush: snapshot,
    setBrush: (patch) => {
      if (patch.color !== undefined) dock.setColor(patch.color);
      if (patch.width !== undefined) dock.setWidth(patch.width);
      if (patch.alpha !== undefined) dock.setAlpha(patch.alpha);
      if (patch.eraser !== undefined) dock.setEraser(patch.eraser);
      return {
        ...snapshot(),
        ...(patch.color === undefined ? {} : { color: patch.color }),
        ...(patch.width === undefined ? {} : { width: clampWidth(patch.width) }),
        ...(patch.alpha === undefined ? {} : { alpha: patch.alpha }),
        ...(patch.eraser === undefined ? {} : { eraser: patch.eraser, on: false }),
      };
    },
    brushToggle: () => { dock.toggle(); },
    paintStrokes: (strokes, options) => commitStrokes(paint, strokes, options),
    paintStroke: (points, options) => commitStrokes(paint, [{ ...(options ?? {}), points }], options),
  };
}