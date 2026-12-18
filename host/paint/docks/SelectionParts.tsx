// 选中坞里的三小段：选择集列表 / 组合与解组 / 布尔运算（P2 从 `PaintSelectionDock.tsx` 切出）。
//
// 选择集用并排胶囊标签（flex-wrap）：每个标签 = 类型 + 名字 + ×，点一下取消这一项；
// 不再借用 `.btns` 的等分大按钮，避免多选骨时排成两列大块把面板撑高。
import { AREA_LABEL, AREA_OPS } from './selection-model.ts';
import type { AreaOp } from '../../../runtime/bones.ts';

export function SelectionList({ parts, bones, partLabel, boneLabel, onRemovePart, onRemoveBone }: {
  readonly parts: readonly string[];
  readonly bones: readonly string[];
  readonly partLabel: (id: string) => string;
  readonly boneLabel: (id: string) => string;
  readonly onRemovePart: (id: string) => void;
  readonly onRemoveBone: (id: string) => void;
}) {
  if (parts.length + bones.length === 0) return null;
  return (
    <div className="selection-chips" data-testid="paint-selection-list">
      {parts.map((id) => (
        <button
          key={`p-${id}`}
          type="button"
          className="selection-chip"
          data-kind="part"
          data-testid={`paint-selection-remove-${id}`}
          title={`取消选中实例 ${partLabel(id)}`}
          onClick={() => onRemovePart(id)}
        >
          <span className="selection-chip-kind">实例</span>
          <span className="selection-chip-name">{partLabel(id)}</span>
          <span className="selection-chip-x" aria-hidden="true">✕</span>
        </button>
      ))}
      {bones.map((id) => (
        <button
          key={`b-${id}`}
          type="button"
          className="selection-chip"
          data-kind="bone"
          data-testid={`paint-selection-remove-${id}`}
          title={`取消选中骨 ${boneLabel(id)}`}
          onClick={() => onRemoveBone(id)}
        >
          <span className="selection-chip-kind">骨</span>
          <span className="selection-chip-name">{boneLabel(id)}</span>
          <span className="selection-chip-x" aria-hidden="true">✕</span>
        </button>
      ))}
    </div>
  );
}

export function GroupButtons({ groupReason, ungroupReason, onGroup, onUngroup }: {
  readonly groupReason: string;
  readonly ungroupReason: string;
  readonly onGroup: () => void;
  readonly onUngroup: () => void;
}) {
  return (
    <div className="btns">
      <button type="button" data-testid="paint-selection-group" title={groupReason === '' ? '把选中实例组合' : groupReason} disabled={groupReason !== ''} onClick={onGroup}>
        组合
      </button>
      <button type="button" data-testid="paint-selection-ungroup" title={ungroupReason === '' ? '拆开选中的组合' : ungroupReason} disabled={ungroupReason !== ''} onClick={onUngroup}>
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
  // 布尔运算 4 颗分两排（一排 4 颗在 292px 坞里会挤成竖排字）。
  const rows: AreaOp[][] = [];
  for (let i = 0; i < AREA_OPS.length; i += 2) rows.push(AREA_OPS.slice(i, i + 2));
  return (
    <>
      {rows.map((row) => (
        <div className="btns" key={row.join('-')}>
          {row.map((op) => {
            const reason = areaReason(op);
            return (
              <button key={op} type="button" data-testid={`paint-selection-${op}`} title={reason === '' ? AREA_LABEL[op] : reason} disabled={reason !== ''} onClick={() => onArea(op, parts)}>
                {AREA_LABEL[op]}
              </button>
            );
          })}
        </div>
      ))}
    </>
  );
}