// 绘画台的写盘动作：把"改哪份素材"补上后交给 `useBoneEdit`。
// 从 `PaintShell.tsx` 切出来只为压 400 行硬线；只被绘画台用，剪辑页不 import。
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import type { PartEdit } from '../../../runtime/interpreters/fig-part.ts';
import type { BoneEditHandle } from '../hooks/useBoneEdit.ts';
import type { AreaOp } from '../../../runtime/bones.ts';
import type { RotateEdit } from '../canvas/paint-canvas-rotate.ts';
import type { ScaleEdit } from '../canvas/paint-canvas-scale.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';
import type { Stroke } from '../../../runtime/interpreters/fig-strokes.ts';
import { partPointsOf } from '../../../runtime/interpreters/part-kind.ts';

type Found = { readonly proto: Prototype; readonly path: string } | null;

/** 形状部件的 paint（边细分的「基准快照」就是它）。 */
type ShapePaint = Extract<Extract<Prototype, { engine: 'fig' }>['parts'][number]['paint'], { type: 'shape' }>;

/** 一块部件当前的点数——面内加点会追加到末尾，新索引就是旧点数。 */
export function pointCountOf(found: Found, part: string): number {
  if (found === null || found.proto.engine !== 'fig') return 0;
  const target = found.proto.parts.find((item) => item.id === part);
  return target === undefined ? 0 : (partPointsOf(target)?.length ?? 0);
}

/** 边多选：普通点选替换，Shift 加减；空白清空。 */
export function nextEdges(
  prev: readonly (readonly [number, number])[],
  edge: readonly [number, number] | null,
  additive: boolean,
): readonly (readonly [number, number])[] {
  if (edge === null) return [];
  if (!additive) return [edge];
  const [a, b] = edge;
  const hit = prev.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (hit < 0) return [...prev, edge];
  return prev.filter((_, i) => i !== hit);
}

/** 面多选：普通点选替换，Shift 加减；空白清空（draw 的 `pickFaces(additive)` 同口径）。 */
export function nextFaces(prev: readonly number[], face: number | null, additive: boolean): readonly number[] {
  if (face === null) return additive ? prev : [];
  if (!additive) return [face];
  return prev.includes(face) ? prev.filter((f) => f !== face) : [...prev, face];
}

/** 框选批量并入边：与单点 Shift 不同，重复命中的已选边保持选中（draw applyBoxSelect 同口径）。 */
export function unionEdges(
  prev: readonly (readonly [number, number])[],
  next: readonly (readonly [number, number])[],
): readonly (readonly [number, number])[] {
  const out = [...prev];
  for (const [a, b] of next) {
    if (!out.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) out.push([a, b]);
  }
  return out;
}

/** 框选批量并入面：重复命中的已选面保持选中。 */
export function unionFaces(prev: readonly number[], next: readonly number[]): readonly number[] {
  return [...new Set([...prev, ...next])];
}

/** 写盘动作要的那几项：`useBoneEdit` 之外的 `editLive` / `endLive` 只在编辑态由草稿提供。 */
type ActionBones = BoneEditHandle & {
  readonly editLive?: (target: string, change: BoneEdit, session: string) => Promise<boolean>;
  readonly endLive?: () => void;
  readonly cancelLive?: () => boolean;
};

/** 写盘动作成一组：所有回调都在做同一件事——把"改哪份素材"补上，再交给 `useBoneEdit`。
 *  编辑态会换成 `usePaintDraft` 的 `edit` / `editLive`（后者让同一会话的连续改动只占一步撤销）。 */
export function paintActions(current: string | null, bones: ActionBones) {
  return {
    onAng: (id: string, ang: number): void => {
      if (current !== null) void bones.edit(current, { k: 'ang', bone: id, ang });
    },
    onBone: (path: string, change: BoneEdit): Promise<boolean> | undefined => {
      if (current === null) return undefined;
      return bones.edit(current, change);
    },
    /** 影响半径等连续输入的实时版本：同一会话只占一步撤销，松手由 onBoneLiveEnd 结束。 */
    onBoneLive: (path: string, change: BoneEdit, session: string): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return (bones.editLive ?? bones.edit)(current, change, session);
    },
    onBoneLiveEnd: (): void => {
      bones.endLive?.();
    },
    /** 图层操作返回新加 / 复制的层 id（其余返回被操作的层 id），给侧栏选层用。 */
    onLayer: async (change: LayerEdit): Promise<string | null> => {
      if (current === null) return null;
      const result = await bones.editResult(current, change);
      return result.ok ? (result.bone === '' ? null : result.bone) : null;
    },
    /** 整层不透明度（M3-03）：拖动滑块的连续改动只占一步撤销（同一层算一个会话）。 */
    onLayerLive: (change: LayerEdit & { readonly k: 'layerOpacity' }): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return (bones.editLive ?? bones.edit)(current, change, `opacity:${change.layer}`);
    },
    /** 松手：结束本次实时会话，下一次拖动另起一步。 */
    onLayerLiveEnd: (): void => {
      bones.endLive?.();
    },
    /** 组件里"选中坞 / 图层栏"这类实例级动作，见 `instanceActions`。 */
    ...instanceActions(current, bones),
    onBindPart: (part: string, next: string | null): void => {
      if (current !== null) void bones.edit(current, { k: 'bone', part, bone: next });
    },
    /** 批量绑 / 解绑：`null` = 解绑，一根 = `boneAll`，多根 = 同链多骨（`bones`）。 */
    onBindParts: (parts: readonly string[], next: readonly string[] | null): void => {
      if (current === null || parts.length === 0) return;
      if (next !== null && next.length > 1) void bones.edit(current, { k: 'bones', parts, bones: next });
      else void bones.edit(current, { k: 'boneAll', parts, bone: next?.[0] ?? null });
    },
    /** 解绑按钮：有选中骨只断这些骨；没选骨才整件解绑（draw `unbindSelection`）。 */
    onUnbind: (parts: readonly string[], selectedBones: readonly string[]): void => {
      if (current === null || parts.length === 0) return;
      void bones.edit(current, { k: 'unbind', parts, bones: selectedBones });
    },
    onRigs: (ids: readonly string[], sim: RigSim): void => {
      if (current !== null) void bones.edit(current, { k: 'rig', bones: ids, sim });
    },
    /** 层内置顶 / 置底：一次编辑，返回是否落盘。 */
    onReorder: (parts: readonly string[], where: 'top' | 'bottom'): Promise<boolean> => {
      if (current === null || parts.length === 0) return Promise.resolve(false);
      return bones.edit(current, { k: 'reorder', parts, where });
    },
    /** 复制 / 镜像复制；成功时返回副本 id，调用方据此换选中。 */
    onDuplicate: async (parts: readonly string[], mirror: boolean): Promise<readonly string[]> => {
      if (current === null || parts.length === 0) return [];
      const out = await bones.editResult(current, { k: 'duplicate', parts, mirror });
      return out.ok ? (out.select ?? []) : [];
    },
    /** 组合选中实例：成功返回 true；成员选择集不变。 */
    onGroup: (parts: readonly string[]): Promise<boolean> => {
      if (current === null || parts.length < 2) return Promise.resolve(false);
      return bones.edit(current, { k: 'group', parts });
    },
    /** 解组选中实例所在的组合；成功返回各组第一个成员，供选择集收敛。 */
    onUngroup: async (parts: readonly string[]): Promise<readonly string[]> => {
      if (current === null || parts.length === 0) return [];
      const out = await bones.editResult(current, { k: 'ungroup', parts });
      return out.ok ? (out.select ?? []) : [];
    },
    /** 合并 / 外裁剪 / 内裁剪 / 求并；成功返回新的选择集（合并 / 求并会缩成一件）。 */
    onArea: async (op: AreaOp, parts: readonly string[]): Promise<readonly string[]> => {
      if (current === null || parts.length === 0) return [];
      const out = await bones.editResult(current, { k: op, parts });
      return out.ok ? (out.select ?? []) : [];
    },
    ...partActions(current, bones),
  };
}

/** 实例进出图层（M3-04 迁入 / M3-05 行拖动）：与"部件几何"分开，只搬归属不改形状。 */
function instanceActions(current: string | null, bones: ActionBones) {
  return {
    /** 迁入实例：命中的件（组合按整组）搬进目标层。 */
    onPartPull: (part: string, layer: string): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'partPull', part, layer });
    },
    /** 实例行拖动：`at` 是目标层去掉自己之后的 z 序下标（0 = 最底）。 */
    onPartMove: (part: string, layer: string, at: number): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'partMove', part, layer, at });
    },
    /** 素材自带透明度（M3-07）：拖动中同一块算一个撤销会话，松手收掉。 */
    onPartAlpha: (part: string, alpha: number): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return (bones.editLive ?? bones.edit)(current, { k: 'partAlpha', part, alpha }, `alpha:${part}`);
    },
    onPartAlphaEnd: (): void => {
      bones.endLive?.();
    },
  };
}

/** 部件形 / 点 / 删除的写盘动作：与骨动作分开只为把 `paintActions` 压在 80 行内。 */
function partActions(current: string | null, bones: ActionBones) {
  return {
    /** 部件级通用编辑（M3-08 方向键微移这类"一次一条"的合成编辑）。 */
    onPartEdit: (change: PartEdit): void => {
      if (current !== null) void bones.edit(current, change);
    },
    onBox: (part: string, box: Box): void => {
      if (current !== null) void bones.edit(current, { k: 'box', part, box });
    },
    /** 整组拖动：逐块提交，任何一块失败就停（后面的不再写，避免写一半）。 */
    onBoxes: async (items: readonly { readonly id: string; readonly box: Box }[]): Promise<boolean> => {
      if (current === null) return false;
      for (const item of items) {
        const ok = await bones.edit(current, { k: 'box', part: item.id, box: item.box });
        if (!ok) return false;
      }
      return true;
    },
    /** 整组旋转：一次 `rotateAll`，失败就一条都不写（与逐块提交的拖动不同）。 */
    onRotates: (edits: readonly RotateEdit[]): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'rotateAll', edits });
    },
    /** 整组缩放：一次 `scaleAll`，失败就一条都不写。 */
    onScales: (edits: readonly ScaleEdit[]): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'scaleAll', edits });
    },
    onRadius: (part: string, radius: number): void => {
      if (current !== null) void bones.edit(current, { k: 'radius', part, radius });
    },
    onStyle: (part: string, style: { fill?: string | null; stroke?: string | null; lineWidth?: number | null; tension?: number | null; texture?: ShapePaint['texture'] | null }): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'style', part, ...style });
    },
    onRename: (part: string, name: string | null): void => {
      if (current !== null) void bones.edit(current, { k: 'rename', part, name });
    },
    onDeletePart: (part: string): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      return bones.edit(current, { k: 'partDelete', part });
    },
    /** 对象态删除选择集（选中坞 / Delete）：部件直接删、骨按所在整棵树（回到根）删，整批一次编辑。 */
    onDeleteSelection: (partIds: readonly string[], boneIds: readonly string[]): Promise<boolean> => {
      if (current === null || (partIds.length === 0 && boneIds.length === 0)) return Promise.resolve(false);
      return bones.edit(current, { k: 'selectionDelete', parts: partIds, bones: boneIds });
    },
    onPoints: (part: string, points: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'points', part, points });
    },
    onAddPoint: (part: string, point: readonly [number, number]): void => {
      if (current !== null) void bones.edit(current, { k: 'pointAdd', part, point });
    },
    onConnect: (part: string, a: number, b: number): void => {
      if (current !== null) void bones.edit(current, { k: 'pointConnect', part, a, b });
    },
    onHoleCut: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'holeCut', part, edges });
    },
    onSubdivide: (part: string, edges: readonly (readonly [number, number])[], n: number, from?: ShapePaint): void => {
      if (current !== null) void bones.edit(current, { k: 'edgeSubdivide', part, edges, n, ...(from === undefined ? {} : { from }) });
    },
    /** 细分实时版本：首次点「细分边」按默认段数立刻分；同一组边改段数时从 `from` 基准重算，只占一步撤销。 */
    onSubdivideLive: (part: string, edges: readonly (readonly [number, number])[], n: number, from?: ShapePaint): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      const session = `subdivide:${part}:${edges.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)).sort().join(',')}`;
      const change: BoneEdit = { k: 'edgeSubdivide', part, edges, n, ...(from === undefined ? {} : { from }) };
      return (bones.editLive ?? bones.edit)(current, change, session);
    },
    /** 「应用」：结束本次细分实时会话（结果保留，可继续下一步编辑 / 撤销）。 */
    onSubdivideEnd: (): void => {
      bones.endLive?.();
    },
    /** 「取消」：放弃本次细分实时会话，草稿还原到点「细分边」之前。 */
    onSubdivideCancel: (): void => {
      bones.cancelLive?.();
    },
    onFillEdges: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceFill', part, edges });
    },
    onDissolveEdges: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'edgeDissolve', part, edges });
    },
    onEdgePointsDelete: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'edgePointsDelete', part, edges });
    },
    onInsertPoint: (part: string, a: number, b: number, point: readonly [number, number]): void => {
      if (current !== null) void bones.edit(current, { k: 'pointInsert', part, a, b, point });
    },
    ...brushActions(current, bones),
    ...deleteActions(current, bones),
    /** 边圆角（M1-05）/ 面圆角（M1-06）与「应用」：见 `filletActions`。 */
    ...filletActions(current, bones),
    /** 三角化：密度拖动同一会话只占一步撤销，应用 / 取消结束会话。 */
    ...triActions(current, bones),
  };
}

/** 三角化动作：从 `from` 基准重算（改密度不叠点），实时会话签名按部件。 */
function triActions(current: string | null, bones: ActionBones) {
  return {
    onTriangulateLive: (part: string, density: number, from?: ShapePaint): Promise<boolean> => {
      if (current === null) return Promise.resolve(false);
      const change: BoneEdit = { k: 'triangulate', part, density, ...(from === undefined ? {} : { from }) };
      return (bones.editLive ?? bones.edit)(current, change, `tri:${part}`);
    },
    onTriangulateEnd: (): void => {
      bones.endLive?.();
    },
    onTriangulateCancel: (): void => {
      bones.cancelLive?.();
    },
  };
}

/** 手绘落盘（M2-01/02）：新建 / 追加两档，一次会话只写一步。 */
function brushActions(current: string | null, bones: ActionBones) {
  return {
    onBrushCommit: async (input: {
      readonly id: string;
      readonly part: string | null;
      readonly strokes: readonly Stroke[];
      readonly layer?: string;
      readonly bone?: string | null;
      readonly name?: string;
    }): Promise<readonly string[]> => {
      if (current === null || input.strokes.length === 0) return [];
      const change: BoneEdit = input.part === null
        ? { k: 'strokeCreate', id: input.id, strokes: input.strokes, bone: input.bone ?? null, ...(input.layer === undefined ? {} : { layer: input.layer }), ...(input.name === undefined ? {} : { name: input.name }) }
        : { k: 'strokeAdd', part: input.part, strokes: input.strokes };
      const out = await bones.editResult(current, change);
      if (!out.ok) return [];
      return out.select ?? (input.part === null ? [] : [input.part]);
    },
    /** 橡皮落盘（M2-03）：整表替换笔迹；擦空的手绘实例由解释器删块。 */
    onEraseStrokes: async (part: string, strokes: readonly Stroke[]): Promise<boolean> => {
      if (current === null) return false;
      const out = await bones.editResult(current, { k: 'strokeErase', part, strokes });
      return out.ok;
    },
    /** 对象态橡皮一次拖动扫过多件：整批一条 `strokeEraseAll`，一次写盘 / 一步撤销。 */
    onEraseStrokesAll: async (edits: readonly { readonly part: string; readonly strokes: readonly Stroke[] }[]): Promise<boolean> => {
      if (current === null || edits.length === 0) return false;
      const out = await bones.editResult(current, { k: 'strokeEraseAll', edits });
      return out.ok;
    },
    /** 精细橡皮（可挖洞）：按顺序给扫过的部件追加擦除掩码，多件也原子提交。 */
    onCutStrokesAll: async (edits: readonly { readonly part: string; readonly cuts: readonly Stroke[] }[]): Promise<boolean> => {
      if (current === null || edits.length === 0) return false;
      const out = await bones.editResult(current, { k: 'strokeCutAll', edits });
      return out.ok;
    },
  };
}

/** 删点 / 删边 / 删面：每种都是"一步编辑"，没有成组口径。 */
function deleteActions(current: string | null, bones: ActionBones) {
  return {
    onDeletePoint: (part: string, index: number): void => {
      if (current !== null) void bones.edit(current, { k: 'pointDelete', part, index });
    },
    /** 删除多个选中点：索引从大到小逐个落，避免前面的删除把后面的下标挤偏。 */
    onDeletePoints: async (part: string, indices: readonly number[]): Promise<boolean> => {
      if (current === null || indices.length === 0) return false;
      const sorted = [...new Set(indices)].sort((a, b) => b - a);
      for (const index of sorted) {
        const out = await bones.editResult(current, { k: 'pointDelete', part, index });
        if (!out.ok) return false;
      }
      return true;
    },
    onDeleteEdge: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'edgeDelete', part, edges });
    },
    onDeleteFace: (part: string, faces: readonly number[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceDelete', part, faces });
    },
    /** 删面清边（M1-07）：面连同只属于它的边一起清，公共边与已有 wire 保留。 */
    onDeleteFaceClean: (part: string, faces: readonly number[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceDeleteClean', part, faces });
    },
    onMeltFace: (part: string, faces: readonly number[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceMelt', part, faces });
    },
    onDissolveFace: (part: string, faces: readonly number[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceDissolve', part, faces });
    },
    /** 拆面：解释器把新部件 id 交回，宿主改选中。 */
    onSplitFace: (part: string, faces: readonly number[]): Promise<readonly string[]> => {
      if (current === null) return Promise.resolve([]);
      return bones.editResult(current, { k: 'faceSplit', part, faces }).then((out) => (out.ok ? out.select ?? [] : []));
    },
  };
}

/** 圆角动作：同一组边 / 面的连续改动只占一步撤销（`editLive` 带会话签名）；`from` 是会话基准快照。 */
function filletActions(current: string | null, bones: ActionBones) {
  const run = (change: FilletChange, session: string): Promise<boolean> => {
    if (current === null) return Promise.resolve(false);
    return (bones.editLive ?? bones.edit)(current, change, session);
  };
  return {
    onFilletEdges: (part: string, edges: readonly (readonly [number, number])[], pct: number, segs: number, from?: ShapePaint): Promise<boolean> => {
      const change: FilletChange = { k: 'edgeFillet', part, edges, pct, segs, ...(from === undefined ? {} : { from }) };
      return run(change, `edge:${part}:${edges.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)).sort().join(',')}`);
    },
    onFilletFaces: (part: string, faces: readonly number[], pct: number, segs: number, from?: ShapePaint): Promise<boolean> => {
      const change: FilletChange = { k: 'faceFillet', part, faces, pct, segs, ...(from === undefined ? {} : { from }) };
      return run(change, `face:${part}:${[...faces].sort((a, b) => a - b).join(',')}`);
    },
    /** 「应用」：结束实时会话（不再替换栈顶），下一次改动另起一步。 */
    onFilletEnd: (): void => {
      bones.endLive?.();
    },
    /** 「取消」：放弃实时会话，草稿还原到本轮改动之前。 */
    onFilletCancel: (): void => {
      bones.cancelLive?.();
    },
  };
}

type FilletChange =
  | { k: 'edgeFillet'; part: string; edges: readonly (readonly [number, number])[]; pct: number; segs: number; from?: ShapePaint }
  | { k: 'faceFillet'; part: string; faces: readonly number[]; pct: number; segs: number; from?: ShapePaint };



