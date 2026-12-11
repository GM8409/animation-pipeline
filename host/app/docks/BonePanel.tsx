// B8d4 · 骨架面板（从 `Inspector.tsx` 拆出：块内聚、Inspector 已顶到 400 行硬线）
//
// draw 的骨架坞（010 / 011）在这边对应四组控件：姿态 `deg`、骨长、加子骨 / 删骨、换父骨。
// 它们的共同前提是"已经选中了一根骨"。
//
// 绑定**不在这里**（2026-12-12 从本面板撤掉）：`binds` 是实例参数（`arch-1.6:53`），
// 写它属于编排侧；站在原型·骨这一面去改一个实例的出生设定，入口本身就错位了。
// 入口在实例属性面板（`Inspector` 的 `InstancePanel`），按这份素材的骨名勾选。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';

export function BonePanel({
  clip,
  bone,
  onEdit,
  status,
  path,
  len,
  parent,
  onBone,
  onDeleteBone,
}: {
  readonly clip: Clip | null;
  readonly bone: string;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  readonly status?: string;
  readonly path: string | null;
  readonly len: number | null;
  readonly parent?: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone?: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
}) {
  const action = `pose:${bone}`;
  const behavior = clip?.behaviors.find((item) => item.action === action);
  const deg = behavior === undefined ? 0 : Number((behavior.params as { deg?: number }).deg ?? 0);
  return (
    <div data-testid="bone-dock" data-bone={bone}>
      <strong>{bone}</strong>
      {behavior === undefined || clip === null ? (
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
      {/* 绑定入口不在这里（2026-12-12）：`binds` 是实例参数，写在实例属性面板，
          骨名勾选由那份素材的 `bones` 给。骨架面板只管结构（长 / 子骨 / 父骨 / 删）。 */}
      {status === undefined ? null : (
        <p data-testid="props-status" style={{ color: '#6f6f7a', marginTop: 6 }}>
          {status}
        </p>
      )}
    </div>
  );
}
