// 骨架多选：选中坞里的「骨架共同能力」（draw 的 `selBoneTools`）。
//
// 共同能力只在编辑 · 骨架出现：影响半径一次写选中的每根骨，应用时逐骨按半径
// 写进各自绑定实例的点，整批仍是一次编辑 / 一次撤销。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import { multiRangeOf } from '../../../runtime/weights.ts';
import { RadiusInput } from './RadiusInput.tsx';

export interface PaintBoneBatchProps {
  readonly proto: Prototype;
  readonly bones: readonly string[];
  readonly onEdit: (change: BoneEdit) => void;
  /** 半径输入实时写入草稿（同会话一步撤销）；不传则退回 onEdit。 */
  readonly onEditLive?: (change: BoneEdit, session: string) => void;
  readonly onEditEnd?: () => void;
  readonly showBuffer: boolean;
  readonly onShowBuffer: (next: boolean) => void;
}

export function PaintBoneBatch({ proto, bones, onEdit, onEditLive, onEditEnd, showBuffer, onShowBuffer }: PaintBoneBatchProps) {
  if (proto.engine !== 'fig') return null;
  const radii = bones.map((id) => proto.bones.find((item) => item.id === id)?.wtR ?? 0);
  const mixed = radii.some((value) => value !== radii[0]);
  const { targets, count, patches } = multiRangeOf(proto, bones);
  const rangedEmpty = bones.every((id) => (proto.bones.find((item) => item.id === id)?.wtR ?? 0) <= 0);
  const enabled = targets > 0;
  const applyReason = targets === 0
    ? '选中骨没有可归点目标：先在对象态绑定一个几何实例'
    : (rangedEmpty ? '选中骨影响半径都是 0：先设半径' : '');
  const apply = (): void => {
    if (patches.length > 0) onEdit({ k: 'weightsAll', edits: patches });
  };
  const previewRadius = (value: number): void => {
    const change: BoneEdit = { k: 'wtRAll', bones, wtR: value };
    if (onEditLive === undefined) onEdit(change);
    else onEditLive(change, 'wtRAll');
  };
  return (
    <details className="dock-sect" open data-testid="paint-bone-batch-sect">
      <summary>骨架共同能力</summary>
      <div className="dock-sect-b">
        <div className="row">
          <span>作用对象</span>
          <b data-testid="paint-bone-batch-count">
            {bones.length > 0 ? `${bones.length} 根骨` : '—'}
          </b>
        </div>
        <label className="row">
          <span>影响半径</span>
          <RadiusInput
            value={mixed ? null : (radii[0] ?? 0)}
            disabled={!enabled}
            testId="paint-bone-batch-radius"
            placeholder={mixed ? '多值' : undefined}
            title={enabled ? '统一设置选中骨的影响半径；0 表示刚性绑定' : applyReason}
            onLive={previewRadius}
            onEnd={onEditEnd}
          />
        </label>
        <label className="row">
          <span>显示缓冲区</span>
          <input
            type="checkbox"
            data-testid="paint-bone-batch-buffer"
            checked={showBuffer}
            onChange={(event) => onShowBuffer(event.target.checked)}
          />
        </label>
        <div className="btns">
          <button
            type="button"
            data-testid="paint-bone-batch-apply"
            disabled={!enabled || rangedEmpty || count === 0}
            title={applyReason}
            onClick={apply}
          >
            应用半径
          </button>
        </div>
        <p className="note">
          应用 = 按半径把选中的每根骨写进它绑定实例的点，半径外摘掉这根骨；取消选择不会清掉缓冲区勾选。
        </p>
      </div>
    </details>
  );
}
