// 选中坞：选择集出现时替代「实例属性」，逐项列实例 / 骨、可单删、可清空（draw 的 `选中` 面板）。
//
// 批量绑定 / 解绑 / 删除选中对象都在这里；组合等仍是下一阶段，不放灰按钮占位。
//
// P2：读数与"能不能点"的判定 → `selection-model.ts`；列表 → `SelectionParts.tsx`。
// 操作按钮统一走通用 `DockActions`：可用按钮进「活动操作」（默认开），置灰按钮进「不可选操作」（默认关）。
import { DockActions } from '../../components/dock/DockActions.tsx';
import type { DockAction, DockActionGroup } from '../../components/dock/DockActions.tsx';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { DockSection } from '../../components/dock/DockSection.tsx';
import { SelectionList } from './SelectionParts.tsx';
import { AREA_LABEL, AREA_OPS, selectionInfoOf } from './selection-model.ts';
import type { PaintSelectionDockProps } from './selection-model.ts';
import type { AreaOp } from '../../../runtime/bones.ts';

export function PaintSelectionDock(props: PaintSelectionDockProps) {
  const { parts, bones, onRemovePart, onRemoveBone, onDeleteSelected, onUnbind, unbindReason, onGroup, onUngroup, onArea, onClear, boneBatch = null, bindPickMode = null, bindEnabled = true, onBind, onRelBind } = props;
  const info = selectionInfoOf(props.found?.proto.engine === 'fig' ? props.found.proto : null, parts, bones);
  const total = parts.length + bones.length;
  const bindBusy = bindPickMode === 'bone' || bindPickMode === 'part';
  const bindActions: DockAction[] = [
    {
      id: 'bind',
      label: bindBusy ? '结束绑定' : '绑定',
      testId: 'paint-selection-bind',
      enabled: bindEnabled && total > 0,
      reason: !bindEnabled ? '绑定只在对象模式可用' : undefined,
      title: !bindEnabled ? undefined : '绑定选中的实例与骨（混合选择直接建立绑定；只选一侧则进入画布拾取）',
      dataState: bindBusy ? 'active' : undefined,
      onClick: onBind,
    },
  ];
  if (bones.length > 0) {
    bindActions.push(
      {
        id: 'bind-child',
        label: bindPickMode === 'relChild' ? '结束绑定子骨' : '绑定子骨',
        testId: 'paint-selection-bind-child',
        enabled: bindEnabled && bones.length === 1,
        reason: !bindEnabled ? '换父骨只在对象模式可用' : bones.length !== 1 ? '先只选一根骨' : undefined,
        title: '点画布上的骨挂到选中骨下',
        dataState: bindPickMode === 'relChild' ? 'active' : undefined,
        onClick: () => onRelBind?.('child', bones[0] ?? null),
      },
      {
        id: 'bind-parent',
        label: bindPickMode === 'relParent' ? '结束绑定父骨' : '绑定父骨',
        testId: 'paint-selection-bind-parent',
        enabled: bindEnabled && bones.length === 1,
        reason: !bindEnabled ? '换父骨只在对象模式可用' : bones.length !== 1 ? '先只选一根骨' : undefined,
        title: '点画布上的一根骨，把选中骨挂到它下面',
        dataState: bindPickMode === 'relParent' ? 'active' : undefined,
        onClick: () => onRelBind?.('parent', bones[0] ?? null),
      },
    );
  }
  const areaAction = (op: AreaOp): DockAction => {
    const reason = info.areaReason(op);
    return {
      id: `area-${op}`,
      label: AREA_LABEL[op],
      testId: `paint-selection-${op}`,
      enabled: reason === '',
      reason,
      title: AREA_LABEL[op],
      onClick: () => onArea(op, parts),
    };
  };
  const [mergeOp, trimOp, trimInOp, unionOp] = AREA_OPS as readonly [AreaOp, AreaOp, AreaOp, AreaOp];
  const actionGroups: DockActionGroup[] = [
    { id: 'bind', actions: bindActions },
    {
      id: 'group',
      actions: [
        {
          id: 'group',
          label: '组合',
          testId: 'paint-selection-group',
          enabled: info.groupReason === '',
          reason: info.groupReason,
          title: '把选中实例组合',
          onClick: onGroup,
        },
        {
          id: 'ungroup',
          label: '解组',
          testId: 'paint-selection-ungroup',
          enabled: info.ungroupReason === '',
          reason: info.ungroupReason,
          title: '拆开选中的组合',
          onClick: onUngroup,
        },
      ],
    },
    { id: 'area-a', actions: [areaAction(mergeOp), areaAction(trimOp)] },
    { id: 'area-b', actions: [areaAction(trimInOp), areaAction(unionOp)] },
    {
      id: 'selection',
      actions: [
        { id: 'clear', label: '清空选择', testId: 'paint-selection-clear', onClick: onClear },
        ...(total === 0 ? [] : [{
          id: 'delete',
          label: '删除选中',
          testId: 'paint-selection-delete',
          title: `删掉选中的 ${parts.length} 个实例与 ${bones.length} 根骨`,
          onClick: onDeleteSelected,
        }]),
        ...(parts.length === 0 ? [] : [{
          id: 'unbind',
          label: '解绑选中',
          testId: 'paint-selection-unbind',
          enabled: unbindReason === '',
          reason: unbindReason,
          title: `把选中的 ${parts.length} 个实例从各自的骨上解绑`,
          onClick: onUnbind,
        }]),
      ],
    },
  ];
  return (
    <DockFrame id="selection" title="选中">
      <DockSection title="选中列表" count={total} defaultOpen testId="paint-selection-list-sect">
        <p className="note" data-testid="paint-selection-count">
          已选 {total} 项（{parts.length} 实例 / {bones.length} 骨）
        </p>
        <SelectionList parts={parts} bones={bones} partLabel={info.partLabel} boneLabel={info.boneLabel} onRemovePart={onRemovePart} onRemoveBone={onRemoveBone} />
      </DockSection>
      {info.memberGroup === null ? null : (
        <p className="note" data-testid="paint-selection-group-hint">
          属于「{info.memberGroup.name}」：选中任一成员即整组选中；用「解组」拆开。
        </p>
      )}
      {boneBatch}
      <DockActions groups={actionGroups} testIdPrefix="paint-selection-actions" />
    </DockFrame>
  );
}