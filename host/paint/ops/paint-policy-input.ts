// 绘画台策略的取数适配：把素材 / 模式 / 选中物 / 当前层收成 `PaintPolicyInput`。
// 策略本身仍在 `paint-policy.ts`；这里只做“从场景里找”，不判断能不能做。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintMode, PaintPolicy, PaintSkeletonTab } from './paint-policy.ts';
import { paintPolicy } from './paint-policy.ts';
import { isRefLayer, paintLayerIdOf, paintLayersOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { partKindMetaOf } from '../../../contract/schema/part-kinds.ts';

export function paintPolicyFor(
  scene: {
    readonly found: { readonly proto: Prototype } | null;
    readonly tree: readonly { readonly id: string }[];
  },
  mode: PaintMode,
  editSub: PaintEditSub,
  skeletonTab: PaintSkeletonTab,
  bone: string | null,
  part: string | null,
  layer: string | null,
  selectedParts: readonly string[] = part === null ? [] : [part],
  bonesSel: number = bone === null ? 0 : 1,
  bonesVisible: boolean = true,
): PaintPolicy {
  const proto = scene.found?.proto.engine === 'fig' ? scene.found.proto : null;
  const partDef = proto?.parts.find((item) => item.id === part) ?? null;
  // 选中参考图层时，落件 / 锁定判断都回退到绘画层；参考层本身不参与部件能力。
  const layerId = proto !== null
    ? (paintLayerIdOf(proto, layer ?? partDef?.layer) ?? partDef?.layer ?? proto.layers?.[0]?.id)
    : undefined;
  const activeLayer = layer === null ? undefined : proto?.layers?.find((item) => item.id === layer);
  const paintCount = proto === null ? 0 : paintLayersOf(proto).length;
  // 选中件能力从契约元数据派生：总数用于删除 / 绑定，几何与续画分别按能力位计数。
  const selectedDefs = proto === null
    ? []
    : selectedParts.flatMap((id) => {
      const found = proto.parts.find((item) => item.id === id);
      return found === undefined ? [] : [found];
    });
  const geometry = selectedDefs.filter((item) => partKindMetaOf(item.paint).geometry).length;
  const brushEdit = selectedDefs.filter((item) => partKindMetaOf(item.paint).brushEdit).length;
  const weightable = bone !== null && (proto?.parts.some((item) => {
    if (!partKindMetaOf(item.paint).weights || item.paint.type !== 'shape' || item.paint.points === undefined) return false;
    if (item.bone === bone) return true;
    if (item.binds?.includes(bone) === true) return true;
    return item.wts?.some((row) => row?.some((weight) => weight.bone === bone)) === true;
  }) ?? false);
  return paintPolicy({
    mode,
    editSub,
    skeletonTab,
    tool: 'select',
    hasProject: scene.found !== null,
    hasSkeleton: scene.tree.length > 0,
    boneCount: scene.tree.length,
    selection: { shapes: selectedParts.length, geometry, brushEdit, bones: bonesSel },
    partLocked: partDef?.layer !== undefined && proto?.layers?.find((item) => item.id === partDef.layer)?.locked === true,
    layerLocked: layerId !== undefined && proto?.layers?.find((item) => item.id === layerId)?.locked === true,
    selectedBoneBound: weightable,
    boneExists: bone !== null && scene.tree.some((item) => item.id === bone),
    bonesVisible,
    layerCount: proto === null ? 0 : (proto.layers?.length ?? 1),
    paintLayerCount: proto === null ? 0 : paintCount,
    activeIsRef: isRefLayer(activeLayer),
    hasActiveLayer: proto !== null,
  });
}
