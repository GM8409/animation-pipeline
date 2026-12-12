// B8d4 · 骨架面板（从 `Inspector.tsx` 拆出：块内聚、Inspector 已顶到 400 行硬线）
//
// draw 的骨架坞（010 / 011）在这边对应五组控件：姿态 `deg`、骨长、加子骨 / 删骨、换父骨、
// 以及**部件绑定**。它们的共同前提是"已经选中了一根骨"。
//
// 绑定为什么在这里（2026-12-12，第三次改口，这次按职责线定死）：绑定是**素材**的事实
// （draw 的 `shape.binds` 是 shape 自己的字段；我们的对应物是 `part.bone`），写的是
// proto.json。它曾经被放进实例属性面板（`appear.params.binds`），那是把 clip 当成了
// shape——剪辑侧于是不得不知道骨名，正是用户反复讲的"职责耦合"。
// 现在：画素材的人从画实例到出素材不知道视频剪辑存在；剪辑侧只从工程拿素材，
// 按素材给出的 `pose:<骨>` 接口编排，不再有任何绑定字段。
import { useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import type { BoneRef } from '../session.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';

export function BonePanel({
  clip,
  bone,
  onEdit,
  status,
  path,
  len,
  restAng,
  name,
  parent,
  onBone,
  onDeleteBone,
  parts,
  onBindPart,
  picked,
  nodes,
  onClearPose,
}: {
  readonly clip: Clip | null;
  readonly bone: string;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  readonly status?: string;
  readonly path: string | null;
  readonly len: number | null;
  /** 静息角（原型里的 `ang`，相对父骨；F7 的 `#skAng`）。与姿态 `deg` 是两个概念。 */
  readonly restAng?: number | null;
  /** 骨名（`name` 可空；F7 抄 draw 的 `boneNameInp`）。`id` 永远不变。 */
  readonly name?: string | null;
  readonly parent?: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone?: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
  /** 这份素材的部件与各自的骨（`bone` 空 = 没绑）。绑定是素材事实，写在 proto.json。 */
  readonly parts?: readonly { readonly id: string; readonly bone: string | null }[];
  /** 绑 / 解绑：`bone` 为 null = 解绑；几何保持不动（draw 的 bind 不改变外观）。 */
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
  /** 选中的骨（可多选，Shift 点骨）：多于一根时换成"批量换父"面（F7）。 */
  readonly picked?: readonly BoneRef[];
  /** 这份素材的整棵树：批量换父的候选从它里面剪（自己与后代不许当父）。 */
  readonly nodes?: readonly BoneNode[];
  /** 复位姿态（F7，draw 的 `#skPoseReset`）：删掉这一段全部 `pose:<骨>` 块。 */
  readonly onClearPose?: () => void;
}) {
  const action = `pose:${bone}`;
  const behavior = clip?.behaviors.find((item) => item.action === action);
  const deg = behavior === undefined ? 0 : Number((behavior.params as { deg?: number }).deg ?? 0);
  const many = (picked?.length ?? 0) > 1;
  return (
    <div data-testid="bone-dock" data-bone={bone} data-many={many ? '1' : '0'}>
      <strong>{many ? `${picked?.length ?? 0} 根骨` : (name ?? bone)}</strong>
      {many ? (
        <BatchParent picked={picked ?? []} nodes={nodes ?? []} path={path} onBone={onBone} />
      ) : (
        <>
          {/* `clip === null`：这份面板画在**素材**那一侧（绘画台），素材里没有姿态这回事，
              所以不出现"这一段没有 pose 行为"的提示——那句话是给剪辑页说的。 */}
          {clip === null ? null : behavior === undefined ? (
            <p style={{ color: '#6f6f7a', margin: '4px 0' }}>这一段没有 “{action}” 行为：骨选中了，但没人给它姿态。</p>
          ) : (
            <>
              <Field label="deg">
                <NumberInput
                  label={`${bone} deg`}
                  testId={`deg-${bone}`}
                  value={deg}
                  step={1}
                  onCommit={(next) => onEdit(clip.id, behavior.bid, { params: { deg: next } })}
                />
              </Field>
              <p style={{ color: '#6f6f7a', margin: '4px 0' }}>
                {behavior.bid} · {behavior.at}s → {behavior.at + behavior.dur}s
              </p>
            </>
          )}
        </>
      )}
      {onClearPose === undefined ? null : (
        <div style={{ margin: '4px 0' }}>
          <button
            type="button"
            data-testid="pose-reset"
            title="删掉这一段的全部姿态块（pose:<骨>），骨架回静息"
            onClick={onClearPose}
            style={{ background: '#22222b', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 8px' }}
          >
            复位姿态
          </button>
        </div>
      )}
      {many ? null : (
        <>
          {path !== null && restAng !== null && restAng !== undefined && onBone !== undefined ? (
            <Field label="静息角">
              <NumberInput
                label={`${bone} 静息角`}
                testId={`ang-${bone}`}
                value={restAng}
                step={1}
                onCommit={(next) => onBone(path, { k: 'ang', bone, ang: next })}
              />
            </Field>
          ) : null}
          {path !== null && name !== undefined && onBone !== undefined ? (
            <Field label="骨名">
              <TextInput
                value={name}
                label={`${bone} 骨名`}
                testId={`name-${bone}`}
                placeholder="例如 右上臂"
                onCommit={(next) => onBone(path, { k: 'name', bone, name: next })}
              />
            </Field>
          ) : null}
        </>
      )}
      {many ? null : (
        <>
      {path !== null && len !== null && onBone !== undefined ? (
        <Field label="骨长">
          <NumberInput
            label={`${bone} 骨长`}
            testId={`len-${bone}`}
            value={len}
            step={5}
            min={0}
            onCommit={(next) => onBone(path, { k: 'len', bone, len: next })}
          />
          <button
            type="button"
            data-testid={`add-bone-${bone}`}
            title={`在 ${bone} 的末端加一根子骨（默认 60）`}
            onClick={() => onBone(path, { k: 'add', parent: bone })}
            style={{
              marginLeft: 8,
              background: '#22222b',
              color: 'inherit',
              border: '1px solid #2c2c36',
              borderRadius: 4,
              padding: '1px 8px',
            }}
          >
            ＋ 子骨
          </button>
          {/* 删骨（B8d4，draw 的 `deleteBone`）：画在"子骨"旁边，因为它被拒的理由正是"还有子骨"。
              骨上的部件解绑成无骨（几何停在原位，靠 `part.rot` 保住朝向），不再跟任何骨动。 */}
          {onDeleteBone === undefined ? null : (
            <button
              type="button"
              data-testid={`delete-bone-${bone}`}
              title={`删掉 ${bone}：有子骨会被拒；骨上的部件解绑成无骨（位置不动）、绑在它上面的实例自动解绑`}
              onClick={() => onDeleteBone(path, bone)}
              style={{
                marginLeft: 6,
                background: '#2b1c1c',
                color: 'inherit',
                border: '1px solid #4a2a2a',
                borderRadius: 4,
                padding: '1px 8px',
              }}
            >
              删骨
            </button>
          )}
        </Field>
      ) : null}
      {/* 换父骨（B8d1，draw 的 `#skParent`）：`''` = 回根。候选已剪掉自己与后代，
          所以选哪个都不会成环；成环只剩"有人绕过程序直接改文件"那一种，由 schema 抛。 */}
      {path !== null && parent !== undefined && onBone !== undefined ? (
        <Field label="父骨">
          <select
            data-testid={`parent-${bone}`}
            value={parent.parent ?? ''}
            onChange={(event) => onBone(path, { k: 'parent', bone, parent: event.target.value === '' ? null : event.target.value })}
            style={{ background: '#22222b', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
          >
            {parent.options.map((id) => (
              <option key={id} value={id}>
                {id === '' ? '（根）' : id}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {/* 部件绑定（2026-12-12，draw 的 `shape.binds` / `#bindInfo` / `#unbindBtn`）：
          列出这份素材的部件与各自的骨，点一下绑/解绑。写 proto.json，几何一格不动。
          剪辑侧看不到这一区——它只认 `pose:<骨>`。 */}
      {/* 用 div 不用 `Field`：`Field` 是 `<label>`，里面装一排按钮时
          点按钮会顺着 label 的激活行为再点一次（jsdom 里是实打实的双触发）。 */}
      {path !== null && parts !== undefined && onBindPart !== undefined && parts.length > 0 ? (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, margin: '2px 0' }}>
          <span style={{ width: 56, flex: 'none', color: '#8a8a96' }}>部件</span>
          <div data-testid="part-binds" style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
            {parts.map((part) => (
              <div key={part.id} data-testid={`part-${part.id}`} data-bone={part.bone ?? ''} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ minWidth: 72 }}>{part.id}</span>
                <span style={{ color: '#6f6f7a', flex: 1 }}>{part.bone ?? '未绑骨'}</span>
                {part.bone === bone ? (
                  <button
                    type="button"
                    data-testid={`unbind-part-${part.id}`}
                    title={`把 ${part.id} 从 ${bone} 上解绑（几何停在原处，不再跟姿态）`}
                    style={{ background: '#2b1c1c', color: 'inherit', border: '1px solid #4a2a2a', borderRadius: 4, padding: '1px 6px' }}
                    onClick={() => onBindPart(path, part.id, null)}
                  >
                    解绑
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid={`bind-part-${part.id}`}
                    title={`把 ${part.id} 绑到 ${bone}（几何不动）`}
                    style={{ background: '#1c2620', color: 'inherit', border: '1px solid #2a4a34', borderRadius: 4, padding: '1px 6px' }}
                    onClick={() => onBindPart(path, part.id, bone)}
                  >
                    绑到 {bone}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}
        </>
      )}
      {/* 绑定入口只在素材侧（2026-12-12）：clip 里已经没有 `binds` 这个字段，
          剪辑侧不该为了绑一根骨去读骨架结构。 */}
      {status === undefined ? null : (
        <p data-testid="props-status" style={{ color: '#6f6f7a', marginTop: 6 }}>
          {status}
        </p>
      )}
    </div>
  );
}

/**
 * 批量换父（F7，draw 的 `reparentChildren`）：选中的几根骨一起挂到同一根父骨下。
 *
 * 候选里剪掉选中集自己（挂到自己 / 彼此下必成环），与单根换父的下拉同一条判据。
 * 与 draw 的差别只在入口方向：draw 是"先选父、再拾取子骨"，这里是"先选子骨、再选父"——
 * 同一个"一批骨挂同一父"，因为我们的多选是 Shift 点骨攒出来的。
 */
function BatchParent({
  picked,
  nodes,
  path,
  onBone,
}: {
  readonly picked: readonly BoneRef[];
  readonly nodes: readonly BoneNode[];
  readonly path: string | null;
  readonly onBone?: (path: string, change: BoneEdit) => void;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const self = new Set(picked.map((ref) => ref.bone));
  const options = ['', ...nodes.map((node) => node.id).filter((id) => !self.has(id))];
  const parents = new Set(nodes.filter((node) => self.has(node.id)).map((node) => node.parent));
  const current = parents.size === 1 ? ([...parents][0] ?? '') : '';
  const value = target ?? current;
  return (
    <div style={{ margin: '4px 0' }} data-testid="parent-all">
      <span style={{ color: '#8a8a96', marginRight: 8 }}>{picked.map((ref) => ref.bone).join('、')}</span>
      <select
        data-testid="parent-all-select"
        value={value}
        onChange={(event) => setTarget(event.target.value)}
        style={{ background: '#22222b', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
      >
        {options.map((id) => (
          <option key={id} value={id}>
            {id === '' ? '（根）' : id}
          </option>
        ))}
      </select>
      <button
        type="button"
        data-testid="parent-all-apply"
        disabled={path === null || onBone === undefined}
        title={`把 ${picked.length} 根骨一起挂到 ${value === '' ? '根' : value} 下（各自的世界姿态不动）`}
        onClick={() => {
          if (path === null || onBone === undefined) return;
          onBone(path, { k: 'parentAll', bones: picked.map((ref) => ref.bone), parent: value === '' ? null : value });
        }}
        style={{ marginLeft: 6, background: '#22222b', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 8px' }}
      >
        挂过去
      </button>
    </div>
  );
}
