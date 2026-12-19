// 选中坞的类型与纯计算（P2：从 `PaintSelectionDock.tsx` 搬出）。
//
// 这里全是"看选择集能做什么"：名字怎么念（`图·层`）、属不属于某个组合、组合/解组/布尔运算
// 各自为什么不能点。组件只管把结果摆成按钮。
import type { ReactNode } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { areaReasonOf } from '../../../runtime/bones.ts';
import type { AreaOp } from '../../../runtime/bones.ts';
import { defaultPaintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';

type FigProto = Extract<Prototype, { engine: 'fig' }>;
export type Found = { readonly proto: Prototype } | null;

export type PaintSelectionDockProps = {
  readonly found: Found;
  readonly parts: readonly string[];
  readonly bones: readonly string[];
  readonly onRemovePart: (id: string) => void;
  readonly onRemoveBone: (id: string) => void;
  /** 删除选择集（部件直接删、骨按整棵子树删；一次编辑）。 */
  readonly onDeleteSelected: () => void;
  /** 解绑选中实例（一次 `boneAll` 原子提交）。 */
  readonly onUnbind: () => void;
  readonly unbindReason: string;
  /** 对象态批量绑定 / 换父骨拾取入口。 */
  readonly bindPickMode?: 'bone' | 'part' | 'relChild' | 'relParent' | null;
  readonly bindEnabled?: boolean;
  readonly onBind?: () => void;
  readonly onRelBind?: (kind: 'child' | 'parent', bone: string | null) => void;
  /** 组合 / 解组：组是同层成员集合，不碰几何。 */
  readonly onGroup: () => void;
  readonly onUngroup: () => void;
  /** 合并 / 外裁剪 / 内裁剪 / 求并：成功时选择集可能收敛（合并 / 求并）。 */
  readonly onArea: (op: AreaOp, parts: readonly string[]) => void;
  readonly onClear: () => void;
  /** 编辑 · 骨架的「骨架共同能力」：影响半径 / 应用 / 缓冲区。 */
  readonly boneBatch?: ReactNode;
};

export const AREA_LABEL: Record<AreaOp, string> = { merge: '合并', trim: '外裁剪', trimIn: '内裁剪', union: '求并' };
export const AREA_OPS: readonly AreaOp[] = ['merge', 'trim', 'trimIn', 'union'];

export type SelectionInfo = {
  readonly proto: FigProto | null;
  readonly partLabel: (id: string) => string;
  readonly boneLabel: (id: string) => string;
  /** 选中项全在同一组合里时给出那个组合（用于「属于…」那行提示）。 */
  readonly memberGroup: { readonly id: string; readonly name: string } | null;
  readonly groupReason: string;
  readonly ungroupReason: string;
  readonly areaReason: (op: AreaOp) => string;
};

/** 选择集 → 界面要用的全部读数（一次算完，组件里不再判断"能不能点"）。 */
export function selectionInfoOf(proto: FigProto | null, parts: readonly string[], bones: readonly string[]): SelectionInfo {
  const layerName = (id: string): string | null => {
    const layer = proto?.parts.find((item) => item.id === id)?.layer;
    if (layer === undefined || layer === null) return null;
    return proto?.layers?.find((item) => item.id === layer)?.name ?? layer;
  };
  const partLabel = (id: string): string => {
    const def = proto?.parts.find((item) => item.id === id);
    const layer = layerName(id);
    return `${def?.name ?? id}${layer === null ? '' : `·${layer}`}`;
  };
  const boneLabel = (id: string): string => proto?.bones.find((item) => item.id === id)?.name ?? id;
  const groups = proto?.layers?.flatMap((layer) => layer.groups ?? []) ?? [];
  const groupOfId = (id: string) => groups.find((group) => group.shapeIds.includes(id)) ?? null;
  const selectedGroups = new Set(parts.map((id) => groupOfId(id)?.id).filter((id): id is string => id !== undefined));
  const allGrouped = parts.length > 0 && parts.every((id) => groupOfId(id) !== null);
  const sameGroup = allGrouped && parts.length > 1 && selectedGroups.size === 1;
  const anyGrouped = selectedGroups.size > 0;
  const memberGroup = sameGroup ? groupOfId(parts[0] ?? '') : null;
  const layerIdOf = (id: string): string | undefined =>
    proto?.parts.find((item) => item.id === id)?.layer ?? (proto === null ? undefined : defaultPaintLayerIdOf(proto) ?? undefined);
  const selectedLayers = new Set(parts.map(layerIdOf));
  const locked = proto?.layers?.some((layer) => layer.locked === true && selectedLayers.has(layer.id)) ?? false;
  const groupReason = parts.length < 2
    ? '先选至少 2 个实例'
    : selectedLayers.size > 1
      ? '只能组合同一图层内的实例'
      : sameGroup
        ? '已是一个组合：要拆开请用「解组」'
        : locked
          ? '所在图层已锁定'
          : '';
  const ungroupReason = parts.length === 0
    ? '先选择组合里的实例'
    : !anyGrouped
      ? '选中实例不在任何组合里'
      : !allGrouped
        ? '选中的实例不都在组合里：先只选中同一个组合的成员'
        : '';
  const areaReason = (op: AreaOp): string => {
    if (proto === null) return '只支持 fig 素材';
    if (bones.length > 0) return '先只选实例';
    return areaReasonOf(proto, op, parts);
  };
  return { proto, partLabel, boneLabel, memberGroup, groupReason, ungroupReason, areaReason };
}
