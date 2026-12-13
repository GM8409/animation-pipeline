// 选中坞里的三小段：选择集列表 / 组合与解组 / 布尔运算四格（P2 从 `PaintSelectionDock.tsx` 切出）。
import { AREA_LABEL, AREA_OPS } from './selection-model.ts';
import type { AreaOp } from '../../../runtime/bones.ts';

const ROW = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } as const;

export function SelectionList({ parts, bones, partLabel, boneLabel, onRemovePart, onRemoveBone }: {
  readonly parts: readonly string[];
  readonly bones: readonly string[];
  readonly partLabel: (id: string) => string;
  readonly boneLabel: (id: string) => string;
  readonly onRemovePart: (id: string) => void;
  readonly onRemoveBone: (id: string) => void;
}) {
  return (
    <ul className="paint-list" data-testid="paint-selection-list" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {parts.map((id) => (
        <li key={`p-${id}`} style={ROW}>
          <span>实例 {partLabel(id)}</span>
          <button type="button" data-testid={`paint-selection-remove-${id}`} onClick={() => onRemovePart(id)}>
            移除
          </button>
        </li>
      ))}
      {bones.map((id) => (
        <li key={`b-${id}`} style={ROW}>
          <span>骨 {boneLabel(id)}</span>
          <button type="button" data-testid={`paint-selection-remove-${id}`} onClick={() => onRemoveBone(id)}>
            移除
          </button>
        </li>
      ))}
    </ul>
  );
}

export function GroupButtons({ groupReason, ungroupReason, onGroup, onUngroup }: {
  readonly groupReason: string;
  readonly ungroupReason: string;
  readonly onGroup: () => void;
  readonly onUngroup: () => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
      <button type="button" data-testid="paint-selection-group" style={{ flex: 1 }} title={groupReason === '' ? '把选中实例组合' : groupReason} disabled={groupReason !== ''} onClick={onGroup}>
        组合
      </button>
      <button type="button" data-testid="paint-selection-ungroup" style={{ flex: 1 }} title={ungroupReason === '' ? '拆开选中的组合' : ungroupReason} disabled={ungroupReason !== ''} onClick={onUngroup}>
        解组
      </button>
    </div>
  );
}

export function AreaButtons({ areaReason, onArea, parts }: {
  readonly areaReason: (op: AreaOp) => string;
  readonly onArea: (op: AreaOp, parts: readonly string[]) => void;
  readonly parts: readonly string[];
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 4 }}>
      {AREA_OPS.map((op) => {
        const reason = areaReason(op);
        return (
          <button key={op} type="button" data-testid={`paint-selection-${op}`} title={reason === '' ? AREA_LABEL[op] : reason} disabled={reason !== ''} onClick={() => onArea(op, parts)}>
            {AREA_LABEL[op]}
          </button>
        );
      })}
    </div>
  );
}
