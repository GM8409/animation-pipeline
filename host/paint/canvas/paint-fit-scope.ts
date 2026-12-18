// 适配范围：照 draw 的 `view.js:spaceBounds()`（对象 all / 编辑点线面 active / 编辑骨 tree / 骨架 bound）。
//
// 之前 `usePaintScene` 永远用 `measureFig` 量全素材，所以编辑单件或骨架时右上「适配」
// 仍按整个素材取景，看起来不居中 / 缩放不足。这里按当前模式给同一个 `fitOf` 一份正确的盒。
import type { Box } from '../../../contract/types.ts';
import type { Pose } from '../../../runtime/interpreters/fig-frames.ts';
import { figPartBoxes, measureFig } from '../../../runtime/interpreters/fig.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
import type { Stick } from '../../../runtime/bones.ts';
import type { CanvasProto } from './paint-canvas-geom.ts';
import { editBoneScopeIds, partBoundBones, partInScope } from './paint-scope.ts';

export interface FitScopeOptions {
  readonly edit: boolean;
  readonly boneEdit: boolean;
  readonly objectMode: boolean;
  readonly bone: string | null;
  readonly selBones: readonly string[];
  readonly part: string | null;
}

type BoxLike = Box;

function mergeBox(acc: BoxLike | null, next: BoxLike): BoxLike {
  if (acc === null) return next;
  const x0 = Math.min(acc.x, next.x);
  const y0 = Math.min(acc.y, next.y);
  const x1 = Math.max(acc.x + acc.w, next.x + next.w);
  const y1 = Math.max(acc.y + acc.h, next.y + next.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function stickBox(stick: Pick<Stick, 'x1' | 'y1' | 'x2' | 'y2'>): BoxLike {
  const x0 = Math.min(stick.x1, stick.x2);
  const y0 = Math.min(stick.y1, stick.y2);
  return { x: x0, y: y0, w: Math.abs(stick.x2 - stick.x1), h: Math.abs(stick.y2 - stick.y1) };
}

function unionOf(
  boxes: readonly { readonly id: string; readonly box: BoxLike }[],
  sticks: readonly Stick[],
): BoxLike | null {
  let acc: BoxLike | null = null;
  for (const item of boxes) acc = mergeBox(acc, item.box);
  for (const stick of sticks) acc = mergeBox(acc, stickBox(stick));
  return acc;
}

/**
 * 当前该适配的世界盒：
 * - 对象态：全素材（draw `all`）；
 * - 编辑点 / 边 / 面：当前选中部件（draw `active`；没有选中退回全素材）；
 * - 编辑 · 骨：选中骨树 + 作用域内绑定的部件（draw `tree`）；
 * - 骨架态：骨架 + 有绑定的部件（draw `bound`）。
 */
export function fitBoxOf(proto: CanvasProto, pose: Pose, options: FitScopeOptions): Box {
  const all = (): Box => measureFig(proto, {});
  const partBoxes = figPartBoxes(proto, pose ?? {});
  const sticks = boneSticksOf(proto, pose ?? {});
  if (options.objectMode) {
    // 对象态「适配」也要把骨架算进来：骨链可能伸到实例盒外（尤其新工程手画的件很小、
    // 骨长按内容缩放后），只按实例盒取景会把第二根骨裁到画布外，绑定时根本点不到。
    return unionOf(partBoxes, sticks) ?? all();
  }

  if (options.edit) {
    if (options.boneEdit) {
      const selected = options.selBones.length > 0 ? options.selBones : (options.bone === null ? [] : [options.bone]);
      const ids = editBoneScopeIds(proto, selected);
      if (ids === null) return all();
      const scope = new Set(ids);
      const scopedParts = proto.parts.filter((item) => partInScope(item, scope)).map((item) => item.id);
      const keepParts = new Set(scopedParts);
      const box = unionOf(
        partBoxes.filter((item) => keepParts.has(item.id)),
        sticks.filter((stick) => scope.has(stick.id)),
      );
      return box ?? all();
    }
    if (options.part !== null) {
      const hit = partBoxes.find((item) => item.id === options.part);
      if (hit !== undefined) return hit.box;
    }
    return all();
  }

  // 骨架态（含姿态 / 树页签）：bound —— 骨架全部 + 绑了骨的部件。
  const boundIds = new Set(proto.parts.filter((part) => partBoundBones(part).length > 0).map((part) => part.id));
  const box = unionOf(
    partBoxes.filter((item) => boundIds.has(item.id)),
    sticks,
  );
  return box ?? all();
}