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
  const { parts, bones, onRemovePart, onRemoveBone, onDeleteSelected, onUnbind, unbindReason, onGroup, onUngroup, onArea, onClear, boneBatch = null, bindPickMode = null, bindEnabled = true, onBind, onRelBind } = props;
  const info = selectionInfoOf(props.found?.proto.engine === 'fig' ? props.found.proto : null, parts, bones);
  return (
    <DockFrame id="selection" title="选中">
      <details className="dock-sect" open data-testid="paint-selection-list-sect">
        <summary>选中列表<span className="skbound-count">· {parts.length + bones.length}</span></summary>
        <div className="dock-sect-b">
          <p className="note" data-testid="paint-selection-count">
            已选 {parts.length + bones.length} 项（{parts.length} 实例 / {bones.length} 骨）
          </p>
          <SelectionList parts={parts} bones={bones} partLabel={info.partLabel} boneLabel={info.boneLabel} onRemovePart={onRemovePart} onRemoveBone={onRemoveBone} />
        </div>
      </details>
      {info.memberGroup === null ? null : (
        <p className="note" data-testid="paint-selection-group-hint">
          属于「{info.memberGroup.name}」：选中任一成员即整组选中；用「解组」拆开。
        </p>
      )}
      <div className="btns">
        <button
          type="button"
          data-testid="paint-selection-bind"
          data-state={bindPickMode === 'bone' || bindPickMode === 'part' ? 'active' : undefined}
          disabled={!bindEnabled || parts.length + bones.length === 0}
          title={!bindEnabled ? '绑定只在对象模式可用' : '绑定选中的实例与骨（混合选择直接建立绑定；只选一侧则进入画布拾取）'}
          onClick={onBind}
        >
          {bindPickMode === 'bone' || bindPickMode === 'part' ? '结束绑定' : '绑定'}
        </button>
        {bones.length > 0 ? (
          <>
            <button
              type="button"
              data-testid="paint-selection-bind-child"
              data-state={bindPickMode === 'relChild' ? 'active' : undefined}
              disabled={!bindEnabled || bones.length !== 1}
              title={!bindEnabled ? '换父骨只在对象模式可用' : bones.length !== 1 ? '先只选一根骨' : '点画布上的骨挂到选中骨下'}
              onClick={() => onRelBind?.('child', bones[0] ?? null)}
            >
              {bindPickMode === 'relChild' ? '结束绑定子骨' : '绑定子骨'}
            </button>
            <button
              type="button"
              data-testid="paint-selection-bind-parent"
              data-state={bindPickMode === 'relParent' ? 'active' : undefined}
              disabled={!bindEnabled || bones.length !== 1}
              title={!bindEnabled ? '换父骨只在对象模式可用' : bones.length !== 1 ? '先只选一根骨' : '点画布上的一根骨，把选中骨挂到它下面'}
              onClick={() => onRelBind?.('parent', bones[0] ?? null)}
            >
              {bindPickMode === 'relParent' ? '结束绑定父骨' : '绑定父骨'}
            </button>
          </>
        ) : null}
      </div>
      <GroupButtons groupReason={info.groupReason} ungroupReason={info.ungroupReason} onGroup={onGroup} onUngroup={onUngroup} />
      <AreaButtons areaReason={info.areaReason} onArea={onArea} parts={parts} />
      {boneBatch}
      {/* draw `#dock-selection` 的底部动作就是 `.btns` 一排：`.btns button` 才有深底皮肤。
          计数挪进 title，按钮保持两三字，一排塞得下不折行。 */}
      <div className="btns">
        <button type="button" data-testid="paint-selection-clear" onClick={onClear}>
          清空选择
        </button>
        {parts.length + bones.length === 0 ? null : (
          <button type="button" data-testid="paint-selection-delete" title={`删掉选中的 ${parts.length} 个实例与 ${bones.length} 根骨`} onClick={onDeleteSelected}>
            删除选中
          </button>
        )}
        {parts.length === 0 ? null : (
          <button type="button" data-testid="paint-selection-unbind" title={unbindReason === '' ? `把选中的 ${parts.length} 个实例从各自的骨上解绑` : unbindReason} disabled={unbindReason !== ''} onClick={onUnbind}>
            解绑选中
          </button>
        )}
      </div>
    </DockFrame>
  );
}
