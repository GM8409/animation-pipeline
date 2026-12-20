// B8f · 部件绑定（从 `BonePanel.tsx` 抽出来：绘画台要把"骨结构"与"部件绑定"拆成两个坞）
//
// 语义没变（2026-12-12 定）：绑定是**素材**的事实（`part.bone` = draw 的 `shape.binds`），
// 写 `proto.json`、几何一格不动；剪辑侧看不到这一块，它只认 `pose:<骨>`。
//
// 2026-12-19 横排胶囊化（照选中列表图4的 `实例 part1 ✕` / 横排 `.selection-chips`）：
//   已绑定项 = 横排胶囊，整颗可点解绑（`✕`）；「其他实例」= 同样横排胶囊，尾标 `＋` 点一下追加绑定。
//   仍只断「这一件 × 当前骨」，几何不动。
import { BindChip } from './BindChip.tsx';

export interface PartRow {
  readonly id: string;
  /** 基准骨（坐标帧）；没绑 = null。 */
  readonly bone: string | null;
  /** 多骨关系的完整列表（含基准骨）；缺省时按 `bone` 单骨看。 */
  readonly binds?: readonly string[];
}

interface ChipActionState {
  readonly action?: 'unbind' | 'bind';
  readonly glyph?: string;
  readonly title?: string;
  readonly testId?: string;
  readonly onClick?: () => void;
}

function chipActionOf(
  part: PartRow,
  bound: readonly string[],
  onBone: boolean,
  bone: string | null,
  path: string | null,
  onBindPart?: (path: string, part: string, bone: string | null) => void,
  onUnbindBone?: (path: string, part: string, bone: string) => void,
): ChipActionState {
  if (bone === null || path === null) return {};
  if (onBone) {
    if (onUnbindBone !== undefined) {
      return {
        action: 'unbind',
        glyph: '✕',
        testId: `unbind-part-${part.id}`,
        title: `解除「${part.id}」与骨 ${bone} 的绑定（其余绑定和几何不动）`,
        onClick: () => onUnbindBone(path, part.id, bone),
      };
    }
    if (onBindPart !== undefined && part.bone === bone) {
      return {
        action: 'unbind',
        glyph: '✕',
        testId: `unbind-part-${part.id}`,
        title: `把 ${part.id} 从 ${bone} 上解绑（几何停在原处，不再跟姿态）`,
        onClick: () => onBindPart(path, part.id, null),
      };
    }
    return {};
  }
  if (onBindPart === undefined) return {};
  return {
    action: 'bind',
    glyph: '＋',
    testId: `bind-part-${part.id}`,
    title: `把 ${part.id} 追加绑到 ${bone}（同链多骨，几何不动）`,
    onClick: () => onBindPart(path, part.id, bone),
  };
}

export function PartBinds({
  parts,
  bone,
  path,
  onBindPart,
  onUnbindBone,
  testId = 'part-binds',
  showBones = false,
}: {
  readonly parts: readonly PartRow[];
  /** 当前选中的骨：`null` = 没选骨，只列"各自绑在哪"，不给绑/解绑动作。 */
  readonly bone: string | null;
  readonly path: string | null;
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
  /** 按骨解绑：只断「这一件 × 当前骨」；没给时退回旧的整件解绑回调（供旧调用方/测试）。 */
  readonly onUnbindBone?: (path: string, part: string, bone: string) => void;
  /** 同一坞里可能有两个列表（已绑定 / 其他实例），用不同的 testid 避免重复。 */
  readonly testId?: string;
  /** 「其他实例」里显示它当前绑在哪些骨上；选中骨的「已绑定」区只显示实例名本身。 */
  readonly showBones?: boolean;
}) {
  if (parts.length === 0) return <p className="note">这份素材没有部件</p>;
  return (
    <div className="selection-chips" data-testid={testId}>
      {parts.map((part) => {
        const bound = part.binds !== undefined && part.binds.length > 0
          ? part.binds
          : part.bone === null ? [] : [part.bone];
        const onBone = bone !== null && bound.includes(bone);
        const label = bound.length === 0
          ? `${part.id} · 未绑骨`
          : showBones ? `${part.id} · ${bound.join('、')}` : part.id;
        const chip = chipActionOf(part, bound, onBone, bone, path, onBindPart, onUnbindBone);
        return (
          <BindChip
            key={part.id}
            kind="实例"
            name={label}
            glyph={chip.glyph}
            action={chip.action}
            title={chip.title ?? (bound.length > 0 ? `${part.id} · ${bound.join('、')}` : `${part.id} · 未绑骨`)}
            testId={chip.testId}
            rowTestId={`part-${part.id}`}
            dataBone={part.bone ?? ''}
            dataBinds={bound.join(',')}
            onClick={chip.onClick}
          />
        );
      })}
    </div>
  );
}