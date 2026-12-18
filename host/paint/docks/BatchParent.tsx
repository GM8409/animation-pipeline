// 批量换父（F7，draw 的 `reparentChildren`）：选中的几根骨一起挂到同一根父骨下。
//
// 候选里剪掉选中集自己（挂到自己 / 彼此下必成环），与单根换父的下拉同一条判据。
// 与 draw 的差别只在入口方向：draw 是"先选父、再拾取子骨"，这里是"先选子骨、再选父"——
// 同一个"一批骨挂同一父"，因为我们的多选是 Shift 点骨攒出来的。
import { useState } from 'react';
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import type { BoneRef } from '../session.ts';

export interface BatchParentProps {
  readonly picked: readonly BoneRef[];
  readonly nodes: readonly BoneNode[];
  readonly path: string | null;
  readonly onBone?: (path: string, change: BoneEdit) => void;
}

export function BatchParent({ picked, nodes, path, onBone }: BatchParentProps) {
  const [target, setTarget] = useState<string | null>(null);
  const self = new Set(picked.map((ref) => ref.bone));
  const options = ['', ...nodes.map((node) => node.id).filter((id) => !self.has(id))];
  const parents = new Set(nodes.filter((node) => self.has(node.id)).map((node) => node.parent));
  const current = parents.size === 1 ? ([...parents][0] ?? '') : '';
  const value = target ?? current;
  // 字段行用 draw 的 `.row`（52px 标签 + 控件），下拉用 `select.mini`；按钮一律进 `.btns`
  // —— `.pair` / `.sel` 这两个类名 draw 里没有。
  return (
    <div data-testid="parent-all">
      <p className="note">{picked.map((ref) => ref.bone).join('、')}</p>
      <label className="row">
        <span>父骨</span>
        <select
          className="mini"
          data-testid="parent-all-select"
          value={value}
          onChange={(event) => setTarget(event.target.value)}
        >
          {options.map((id) => (
            <option key={id} value={id}>
              {id === '' ? '（根）' : id}
            </option>
          ))}
        </select>
      </label>
      <div className="btns">
        <button
          type="button"
          data-testid="parent-all-apply"
          disabled={path === null || onBone === undefined}
          title={`把 ${picked.length} 根骨一起挂到 ${value === '' ? '根' : value} 下（各自的世界姿态不动）`}
          onClick={() => {
            if (path === null || onBone === undefined) return;
            onBone(path, { k: 'parentAll', bones: picked.map((ref) => ref.bone), parent: value === '' ? null : value });
          }}
        >
          挂过去
        </button>
      </div>
    </div>
  );
}
