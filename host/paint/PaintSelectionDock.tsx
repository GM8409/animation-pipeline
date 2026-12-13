// 选中坞：选择集出现时替代「实例属性」，逐项列实例 / 骨、可单删、可清空（draw 的 `选中` 面板）。
//
// 批量绑定 / 解绑 / 删除选中对象都在这里；组合等仍是下一阶段，不放灰按钮占位。
import type { ReactNode } from 'react';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { DockFrame } from '../components/dock/DockFrame.tsx';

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
