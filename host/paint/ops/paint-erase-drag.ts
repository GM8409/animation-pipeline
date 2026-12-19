// 橡皮拖拽状态机（纯函数，不碰 React / 写盘）：
// 对象态扫一层多件、编辑态擦单件，共用同一套「按件累积 → 算编辑 → 拼预览」。
import type { Part } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { editBoneOf } from '../../../runtime/bones.ts';
import { paintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { partKindMetaOf } from '../../../contract/schema/part-kinds.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;
import { hasPaintedStroke, strokesOfPart } from '../../../runtime/interpreters/fig-strokes.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import { beginFineCut, eraseWholeOps, extendCut } from '../../../runtime/interpreters/fig-stroke-erase.ts';

export interface EraseEntry {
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

export interface EraseStepOptions {
  readonly fine: boolean;
  readonly radius: number;
  readonly minHalf: number;
  readonly minStep: number;
}

export interface CutEdit {
  readonly part: string;
  readonly cuts: readonly Stroke[];
}

export interface EraseEdit {
  readonly part: string;
  readonly strokes: readonly Stroke[];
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

export function makeEraseEntry(part: Part): EraseEntry {
  const ops = strokesOfPart(part);
  return { part, ops, remaining: ops, cuts: [], hit: false, active: false };
}

/** 对象态第一次按下：缓存当前图层可擦部件（含擦除掩码的几何挂笔）。 */
export function beginLayerErase(proto: FigProto, layerId: string | null): Map<string, EraseEntry> {
  const map = new Map<string, EraseEntry>();
  const currentLayer = paintLayerIdOf(proto, layerId) ?? proto.layers[0]?.id;
  for (const part of proto.parts) {
    if (!partKindMetaOf(part.paint).strokes) continue;
    if (part.visible === false) continue;
    if ((part.layer ?? paintLayerIdOf(proto, null) ?? proto.layers[0]?.id) !== currentLayer) continue;
    if (!hasPaintedStroke(strokesOfPart(part))) continue;
    map.set(part.id, makeEraseEntry(part));
  }
  return map;
}

function applyWhole(entry: EraseEntry, local: readonly [number, number], radius: number, minHalf: number): { entry: EraseEntry; changed: boolean } {
  const out = eraseWholeOps(entry.remaining, local, radius, minHalf);
  if (!out.changed) return { entry, changed: false };
  return { entry: { ...entry, remaining: out.ops, hit: true }, changed: true };
}

function applyFine(entry: EraseEntry, local: readonly [number, number], radius: number, minStep: number): { entry: EraseEntry; changed: boolean } {
  if (!entry.active) {
    const cut = beginFineCut(entry.ops, local, radius);
    if (cut === null) return { entry, changed: false };
    return { entry: { ...entry, cuts: [cut], active: true }, changed: true };
  }
  const cut = entry.cuts[entry.cuts.length - 1];
  if (cut === undefined) return { entry, changed: false };
  const next = extendCut(cut, local, minStep);
  if (next === cut) return { entry, changed: false };
  return { entry: { ...entry, cuts: [...entry.cuts.slice(0, -1), next] }, changed: true };
}

/** 对当前拖拽里所有可擦条目应用一次指针位置；返回是否有条目真的变了。 */
export function applyEraseEntries(
  entries: Map<string, EraseEntry>,
  point: { readonly x: number; readonly y: number },
  opts: EraseStepOptions,
): boolean {
  let changed = false;
  for (const [id, entry] of entries) {
    const can = opts.fine ? entry.active || hasPaintedStroke(entry.ops) : hasPaintedStroke(entry.remaining);
    if (!can) continue;
    const local = pointInPart(entry.part, point);
    const out = opts.fine
      ? applyFine(entry, local, opts.radius, opts.minStep)
      : applyWhole(entry, local, opts.radius, opts.minHalf);
    if (!out.changed) continue;
    entries.set(id, out.entry);
    changed = true;
  }
  return changed;
}

/** 本次拖动真正改到需要提交的条目。 */
export function eraseFinalsOf(entries: Map<string, EraseEntry>, fine: boolean): EraseEntry[] {
  return [...entries.values()].filter((entry) => (fine ? entry.cuts.length > 0 : entry.hit));
}

export function cutEditsOf(entries: readonly EraseEntry[]): CutEdit[] {
  return entries.map((entry) => ({ part: entry.part.id, cuts: entry.cuts }));
}

export function eraseEditsOf(entries: readonly EraseEntry[]): EraseEdit[] {
  return entries.map((entry) => ({
    part: entry.part.id,
    strokes: hasPaintedStroke(entry.remaining) ? entry.remaining : [],
  }));
}

/** 把当前拖动累积的擦后状态拼成预览 proto：交给画布 overrideRef，不写盘也不进草稿。 */
export function previewErase(base: Prototype | null, entries: readonly EraseEntry[], fine: boolean): FigProto | null | undefined {
  if (base === null || entries.length === 0) return undefined;
  const edit = fine
    ? { k: 'strokeCutAll' as const, edits: cutEditsOf(entries) }
    : { k: 'strokeEraseAll' as const, edits: eraseEditsOf(entries) };
  const out = editBoneOf(base, edit);
  return out === null || out.proto.engine !== 'fig' ? undefined : out.proto;
}