// 选中坞：选择集出现时替代「实例属性」，逐项列实例 / 骨、可单删、可清空（draw 的 `选中` 面板）。
//
// 批量绑定 / 解绑 / 删除选中对象都在这里；组合等仍是下一阶段，不放灰按钮占位。
//
// P2：读数与"能不能点"的判定 → `selection-model.ts`；列表 / 组合 / 布尔三小段 → `SelectionParts.tsx`。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { AreaButtons, GroupButtons, SelectionList } from './SelectionParts.tsx';
import { selectionInfoOf } from './selection-model.ts';
import type { PaintSelectionDockProps } from './selection-model.ts';

export function PaintSelectionDock(props: PaintSelectionDockProps) {
  const { parts, bones, onRemovePart, onRemoveBone, onDeleteSelected, onUnbind, unbindReason, onGroup, onUngroup, onArea, onClear, boneBatch = null } = props;
  const info = selectionInfoOf(props.found?.proto.engine === 'fig' ? props.found.proto : null, parts, bones);
  return (
    <DockFrame id="selection" title="选中">
      <p className="muted" data-testid="paint-selection-count" style={{ margin: '0 0 6px' }}>
        已选 {parts.length + bones.length} 项（{parts.length} 实例 / {bones.length} 骨）
      </p>
      <SelectionList parts={parts} bones={bones} partLabel={info.partLabel} boneLabel={info.boneLabel} onRemovePart={onRemovePart} onRemoveBone={onRemoveBone} />
      {info.memberGroup === null ? null : (
        <p className="muted" style={{ margin: '6px 0 0' }} data-testid="paint-selection-group-hint">
          属于「{info.memberGroup.name}」：选中任一成员即整组选中；用「解组」拆开。
        </p>
      )}
      <GroupButtons groupReason={info.groupReason} ungroupReason={info.ungroupReason} onGroup={onGroup} onUngroup={onUngroup} />
      <AreaButtons areaReason={info.areaReason} onArea={onArea} parts={parts} />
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
        <button type="button" data-testid="paint-selection-unbind" style={{ marginTop: 6, width: '100%' }} title={unbindReason} disabled={unbindReason !== ''} onClick={onUnbind}>
          解绑选中（{parts.length}）
        </button>
      )}
    </DockFrame>
  );
}
