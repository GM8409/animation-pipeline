// B8f · 部件绑定（从 `BonePanel.tsx` 抽出来：绘画台要把"骨结构"与"部件绑定"拆成两个坞）
//
// 语义没变（2026-12-12 定）：绑定是**素材**的事实（`part.bone` = draw 的 `shape.binds`），
// 写 `proto.json`、几何一格不动；剪辑侧看不到这一块，它只认 `pose:<骨>`。
//
// 2026-12-18 紧凑化（照 draw 的 `#skBoundPose` / `.skbound-row`）：
//   一行一个部件（.skbound-row），解绑/绑定是行内小按钮（.skbound-x）；
//   不再给每个部件另起一行 `.btns`（2N 行会把坞拉得很长）。
export interface PartRow {
  readonly id: string;
  /** 基准骨（坐标帧）；没绑 = null。 */
  readonly bone: string | null;
  /** 多骨关系的完整列表（含基准骨）；缺省时按 `bone` 单骨看。 */
  readonly binds?: readonly string[];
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
  /** 当前选中的骨：`null` = 没选骨，只列"各自绑在哪"，不给绑/解绑按钮。 */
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
    <div className="skbound" data-testid={testId}>
      {parts.map((part) => {
        const bound = part.binds !== undefined && part.binds.length > 0
          ? part.binds
          : part.bone === null ? [] : [part.bone];
        const onBone = bone !== null && bound.includes(bone);
        const label = bound.length === 0
          ? `${part.id} · 未绑骨`
          : showBones ? `${part.id} · ${bound.join('、')}` : part.id;
        const activeBone = bone;
        const activePath = path;
        let action = null;
        if (activeBone !== null && activePath !== null) {
          if (onBone) {
            if (onUnbindBone !== undefined) {
              action = (
                <button
                  type="button"
                  className="skbound-x"
                  data-testid={`unbind-part-${part.id}`}
                  data-unbind-bone={activeBone}
                  title={`解除「${part.id}」与骨 ${activeBone} 的绑定（其余绑定和几何不动）`}
                  onClick={() => onUnbindBone(activePath, part.id, activeBone)}
                >
                  解绑
                </button>
              );
            } else if (onBindPart !== undefined && part.bone === activeBone) {
              action = (
                <button
                  type="button"
                  className="skbound-x"
                  data-testid={`unbind-part-${part.id}`}
                  title={`把 ${part.id} 从 ${activeBone} 上解绑（几何停在原处，不再跟姿态）`}
                  onClick={() => onBindPart(activePath, part.id, null)}
                >
                  解绑
                </button>
              );
            }
          } else if (onBindPart !== undefined) {
            action = (
              <button
                type="button"
                className="skbound-x"
                data-testid={`bind-part-${part.id}`}
                title={`把 ${part.id} 追加绑到 ${activeBone}（同链多骨，几何不动）`}
                onClick={() => onBindPart(activePath, part.id, activeBone)}
              >
                绑到 {activeBone}
              </button>
            );
          }
        }
        return (
          <div
            className="skbound-row"
            key={part.id}
            data-testid={`part-${part.id}`}
            data-bone={part.bone ?? ''}
            data-binds={bound.join(',')}
          >
            <span title={bound.length > 0 ? `${part.id} · ${bound.join('、')}` : `${part.id} · 未绑骨`}>{label}</span>
            {action}
          </div>
        );
      })}
    </div>
  );
}