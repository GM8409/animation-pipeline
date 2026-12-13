// 骨架多选：选中坞里的「骨架共同能力」（draw 的 `selBoneTools`）。
//
// 共同能力只在编辑 · 骨架出现：影响半径一次写选中的每根骨，应用时逐骨按半径
// 写进各自绑定实例的点，整批仍是一次编辑 / 一次撤销。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import { multiRangeOf } from '../../../runtime/weights.ts';

export interface PaintBoneBatchProps {
  readonly proto: Prototype;
  readonly bones: readonly string[];
  readonly onEdit: (change: BoneEdit) => void;
  readonly showBuffer: boolean;
  readonly onShowBuffer: (next: boolean) => void;
}

export function PaintBoneBatch({ proto, bones, onEdit, showBuffer, onShowBuffer }: PaintBoneBatchProps) {
  if (proto.engine !== 'fig') return null;
  const radii = bones.map((id) => proto.bones.find((item) => item.id === id)?.wtR ?? 0);
  const mixed = radii.some((value) => value !== radii[0]);
  const { targets, count, patches } = multiRangeOf(proto, bones);
  const rangedEmpty = bones.every((id) => (proto.bones.find((item) => item.id === id)?.wtR ?? 0) <= 0);
  const enabled = targets > 0;
  const applyReason = targets === 0
    ? '选中骨没有可归点目标：先在对象态绑定一个几何实例'
    : (rangedEmpty ? '选中骨影响半径都是 0：先设半径' : '');
  const setRadius = (raw: string): void => {
    const value = Math.max(0, Number(raw) || 0);
    onEdit({ k: 'wtRAll', bones, wtR: value });
  };
  const apply = (): void => {
    if (patches.length > 0) onEdit({ k: 'weightsAll', edits: patches });
  };
  return (
    <details open style={{ marginTop: 10 }}>
      <summary>骨架共同能力</summary>
      <p className="muted" data-testid="paint-bone-batch-count" style={{ margin: '6px 0' }}>
        {bones.length > 0 ? `共同作用于 ${bones.length} 根骨` : '先选择至少一根骨'}
      </p>
      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span>影响半径</span>
        <input
          type="number"
          min={0}
          step={0.01}
          data-testid="paint-bone-batch-radius"
          disabled={!enabled}
          title={enabled ? '统一设置选中骨的影响半径；0 表示刚性绑定' : applyReason}
          value={mixed ? '' : String(radii[0] ?? 0)}
          placeholder={mixed ? '多值' : ''}
          onChange={(event) => setRadius(event.target.value)}
        />
      </label>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 6 }}>
        <span>
          半径内 <b data-testid="paint-bone-batch-range">{count > 0 ? `${count} 点` : '—'}</b>
        </span>
        <button
          type="button"
          data-testid="paint-bone-batch-apply"
          disabled={!enabled || rangedEmpty || count === 0}
          title={applyReason}
          onClick={apply}
        >
          应用
        </button>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 6 }}>
        <span>显示缓冲区</span>
        <input
          type="checkbox"
          data-testid="paint-bone-batch-buffer"
          checked={showBuffer}
          onChange={(event) => onShowBuffer(event.target.checked)}
        />
      </label>
      <p className="muted" style={{ margin: '6px 0 0' }}>
        应用 = 按半径把选中的每根骨写进它绑定实例的点，半径外摘掉这根骨；取消选择不会清掉缓冲区勾选。
      </p>
    </details>
  );
}
