// 选中坞：选择集出现时替代「实例属性」，逐项列实例 / 骨、可单删、可清空（draw 的 `选中` 面板）。
//
// 批量绑定 / 解绑 / 删除选中对象都在这里；组合等仍是下一阶段，不放灰按钮占位。
import type { ReactNode } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { areaReasonOf } from '../../../runtime/bones.ts';
import type { AreaOp } from '../../../runtime/bones.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';

type Found = { readonly proto: Prototype } | null;

export function PaintSelectionDock({
  found,
  parts,
  bones,
  onRemovePart,
  onRemoveBone,
  onDeleteSelected,
  onUnbind,
  unbindReason,
  onGroup,
  onUngroup,
  onArea,
  onClear,
  boneBatch = null,
}: {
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
  /** 组合 / 解组：组是同层成员集合，不碰几何。 */
  readonly onGroup: () => void;
  readonly onUngroup: () => void;
  /** 合并 / 外裁剪 / 内裁剪 / 求并：成功时选择集可能收敛（合并 / 求并）。 */
  readonly onArea: (op: AreaOp, parts: readonly string[]) => void;
  readonly onClear: () => void;
  /** 编辑 · 骨架的「骨架共同能力」：影响半径 / 应用 / 缓冲区。 */
  readonly boneBatch?: ReactNode;
}) {
  const proto = found?.proto.engine === 'fig' ? found.proto : null;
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
  const memberGroup = sameGroup ? groupOfId(parts[0]!) : null;
  const layerIdOf = (id: string): string | undefined =>
    proto?.parts.find((item) => item.id === id)?.layer ?? proto?.layers?.[0]?.id;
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
  return (
    <DockFrame id="selection" title="选中">
      <p className="muted" data-testid="paint-selection-count" style={{ margin: '0 0 6px' }}>
        已选 {parts.length + bones.length} 项（{parts.length} 实例 / {bones.length} 骨）
      </p>
      <ul className="paint-list" data-testid="paint-selection-list" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {parts.map((id) => (
          <li key={`p-${id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>实例 {partLabel(id)}</span>
            <button type="button" data-testid={`paint-selection-remove-${id}`} onClick={() => onRemovePart(id)}>
              移除
            </button>
          </li>
        ))}
        {bones.map((id) => (
          <li key={`b-${id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span>骨 {boneLabel(id)}</span>
            <button type="button" data-testid={`paint-selection-remove-${id}`} onClick={() => onRemoveBone(id)}>
              移除
            </button>
          </li>
        ))}
      </ul>
      {memberGroup === null ? null : (
        <p className="muted" style={{ margin: '6px 0 0' }} data-testid="paint-selection-group-hint">
          属于「{memberGroup.name}」：选中任一成员即整组选中；用「解组」拆开。
        </p>
      )}
      <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
        <button
          type="button"
          data-testid="paint-selection-group"
          style={{ flex: 1 }}
          title={groupReason === '' ? '把选中实例组合' : groupReason}
          disabled={groupReason !== ''}
          onClick={onGroup}
        >
          组合
        </button>
        <button
          type="button"
          data-testid="paint-selection-ungroup"
          style={{ flex: 1 }}
          title={ungroupReason === '' ? '拆开选中的组合' : ungroupReason}
          disabled={ungroupReason !== ''}
          onClick={onUngroup}
        >
          解组
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 4 }}>
        {(['merge', 'trim', 'trimIn', 'union'] as const).map((op) => {
          const labels = { merge: '合并', trim: '外裁剪', trimIn: '内裁剪', union: '求并' } as const;
          const reason = areaReason(op);
          return (
            <button
              key={op}
              type="button"
              data-testid={`paint-selection-${op}`}
              title={reason === '' ? labels[op] : reason}
              disabled={reason !== ''}
              onClick={() => onArea(op, parts)}
            >
              {labels[op]}
            </button>
          );
        })}
      </div>
      {boneBatch}
      <button type="button" data-testid="paint-selection-clear" style={{ marginTop: 8, width: '100%' }} onClick={onClear}>
        清空选择
      </button>
      {parts.length + bones.length === 0 ? null : (
        <button type="button" data-testid="paint-selection-delete" style={{ marginTop: 6, width: '100%' }} onClick={onDeleteSelected}>
          删除选中（{parts.length} 实例 / {bones.length} 骨）
        </button>
      )}
      {parts.length === 0 ? null : (
        <button
          type="button"
          data-testid="paint-selection-unbind"
          style={{ marginTop: 6, width: '100%' }}
          title={unbindReason}
          disabled={unbindReason !== ''}
          onClick={onUnbind}
        >
          解绑选中（{parts.length}）
        </button>
      )}
    </DockFrame>
  );
}
