// B6d · 检查器：**按选中类型分派坞表**（draw 的 010 / 040 / 111 / 112 四张图）
//
//   选中骨   → 骨架面板（`pose:<骨>` 的 deg）
//   选中实例 → 实例面板：身份 + 删除 + 行为块列表，点一块展开它的参数
//   什么都没选 → 空态
//
// 为什么参数控件不手写：控件由 `params.ts` 从 schema 生成（见那个文件的头注释）。
// 这里只做三件事——把字段映射成控件、把改动拼成**整块 params**、把清空翻译成删键。
import { useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Behavior } from '../../../contract/schema/behavior.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { EnumSelect } from '../../components/atoms/EnumSelect.tsx';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import type { BehaviorPatch } from '../patch.ts';
import type { ParamField } from '../params.ts';
import type { BoneRef } from '../session.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import { eraseAt, paramFields, writeAt } from '../params.ts';

export interface InspectorProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  /** 选中的骨（带实例，B7d）：`bones.length > 0` 就换骨表，骨名只在这张表里用。 */
  readonly bones: readonly BoneRef[];
  /** 选中骨所在原型的 kind（B7j）：改骨长要写回它那一份，拿不到就不给控件。 */
  readonly boneKind?: string | null;
  /** 选中骨当前的原型骨长（不含 unit）；`null` = 拿不到（code 原型 / 没选中）。 */
  readonly boneLen?: number | null;
  /** 换父骨的候选（B8d1，draw 的 `#skParent`）：`parent` 是现在挂谁，`options` 为 `''`（根）+ 可选的父。 */
  readonly boneParent?: { readonly parent: string | null; readonly options: readonly string[] };
  /** 改结构：改骨长 / 加子骨，落到 `boneKind` 那份原型。 */
  readonly onBone?: (kind: string, change: BoneEdit) => void;
  /** 选中的行为块（检查器第三态）。 */
  readonly bid: string | null;
  readonly onSelectBid: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  readonly onDelete?: (id: string) => void;
  /** 当前选中集（B8c0）：组合要 ≥2 个，解组要求选中集里有成员属于某个组。 */
  readonly shapes?: readonly string[];
  /** 选中集是否已有成员在组里：决定"解组"能不能点。 */
  readonly grouped?: boolean;
  readonly onGroup?: (mode: 'group' | 'ungroup') => void;
  /** 绑定拾取（B8c2）：`picking` 非空 = 正在等一次"点实例"，再点一次按钮就是取消。 */
  readonly bindPick?: { readonly bones: readonly string[] } | null;
  readonly onBind?: () => void;
  /** 这个实例现在绑着哪些骨（B8c4）：空/未给就不显示绑定区。 */
  readonly bindList?: readonly string[];
  /** 摘一根（`bone` 为 null = 全解）。 */
  readonly onUnbind?: (id: string, bone: string | null) => void;
  readonly status?: string;
}

export function Inspector(props: InspectorProps) {
  if (props.bones.length > 0) {
    return (
      <BonePanel
        clip={props.clip}
        bone={props.bones[0]?.bone ?? ''}
        onEdit={props.onEdit}
        status={props.status}
        path={props.boneKind ?? null}
        len={props.boneLen ?? null}
        parent={props.boneParent}
        onBone={props.onBone}
        onBind={props.onBind}
        picking={props.bindPick != null}
      />
    );
  }
  if (props.clip === null || props.instanceId === null) {
    return <Empty>点画布上的实例：这里会按"选中什么"换一张表。</Empty>;
  }
  return <InstancePanel {...props} instanceId={props.instanceId} />;
}

/** 数字输入，但允许空。空 = 这一项没填（从 params 里删掉），不是 0。 */
function MaybeNumber({ field, testId, onCommit }: { field: ParamField; testId: string; onCommit: (value: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const current = typeof field.value === 'number' ? field.value : null;
  const text = draft ?? (current === null ? '' : String(current));

  const commit = (): void => {
    if (draft === null) return;
    setDraft(null);
    const trimmed = draft.trim();
    if (trimmed === '') {
      if (current !== null) onCommit(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(Math.max(parsed, field.min ?? -Infinity), field.max ?? Infinity);
    if (clamped !== current) onCommit(clamped);
  };

  return (
    <input
      key={`${testId}:${text}`}
      type="number"
      inputMode="decimal"
      aria-label={field.label}
      data-testid={testId}
      defaultValue={text}
      placeholder={field.blank ? '未填' : undefined}
      style={{ width: 72, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          (event.target as HTMLInputElement).blur();
        }
        if (event.key === 'Escape') {
          setDraft(null);
          (event.target as HTMLInputElement).value = text;
        }
      }}
    />
  );
}

/** 一格字段 → 一个控件。`pair` 是两个输入一起写（`opacity` 这类定长对）。 */
function ParamControl({ field, onPatch }: { field: ParamField; onPatch: (path: readonly string[], value: unknown) => void }) {
  const testId = `p-${field.label}`;
  if (field.kind === 'enum') {
    return <EnumSelect value={typeof field.value === 'string' ? field.value : null} options={field.options ?? []} label={field.label} testId={testId} onCommit={(value) => onPatch(field.path, value)} />;
  }
  if (field.kind === 'text' || field.kind === 'either') {
    return <TextInput value={typeof field.value === 'string' ? field.value : null} label={field.label} testId={testId} onCommit={(value) => onPatch(field.path, value)} />;
  }
  if (field.kind === 'pair') {
    const pair = Array.isArray(field.value) ? field.value : [null, null];
    return (
      <span style={{ display: 'flex', gap: 4 }}>
        {[0, 1].map((i) => (
          <MaybeNumber
            key={i}
            field={{ ...field, value: pair[i] ?? null, blank: pair[i] === null }}
            testId={`${testId}-${i}`}
            onCommit={(value) => {
              const next = [pair[0] ?? null, pair[1] ?? null];
              next[i] = value;
              // 对里只要有一边是空的，就整对删掉：schema 只收长度 2 的数组。
              if (next[0] === null || next[1] === null) onPatch(field.path, null);
              else onPatch(field.path, next);
            }}
          />
        ))}
      </span>
    );
  }
  return <MaybeNumber field={field} testId={testId} onCommit={(value) => onPatch(field.path, value)} />;
}

/** 一个行为块的参数表。改动是**整块 params** 出去（`patch.ts` 里也是整块换）。 */
function ParamsForm({ behavior, onEdit }: { behavior: Behavior; onEdit: (patch: BehaviorPatch) => void }) {
  const fields = paramFields(behavior.action, behavior.params);
  const patch = (path: readonly string[], value: unknown): void => {
    const next = value === null ? eraseAt(behavior.params, path) : writeAt(behavior.params, path, value);
    onEdit({ params: next });
  };

  if (fields.length === 0) {
    return <p style={{ color: '#6f6f7a', margin: '2px 0' }}>“{behavior.action}” 没有参数面板（不在 IMPLEMENTED_VERBS 里）</p>;
  }
  return (
    <div data-testid="params-form">
      {fields.map((field) => (
        <Field key={field.label} label={field.label}>
          <ParamControl field={field} onPatch={patch} />
        </Field>
      ))}
    </div>
  );
}

/** 实例面板：身份、删除、行为块列表；点一块 → 展开它的参数。 */
function InstancePanel({ clip, instanceId, bid, onSelectBid, onEdit, onDelete, shapes, grouped, onGroup, status, bindList, onUnbind }: InspectorProps & { readonly instanceId: string }) {
  const behaviors = clip?.behaviors.filter((behavior) => behavior.id === instanceId) ?? [];
  if (clip === null) return <Empty>还没有打开工程。</Empty>;
  if (behaviors.length === 0) return <Empty>“{instanceId}” 这一段里没有行为块：它可能是 carry 进来的（B8）。</Empty>;
  const proto = (behaviors[0]?.action === 'appear' ? (behaviors[0].params as { proto?: string }).proto : undefined) ?? '?';

  return (
    <div data-testid="props-dock" data-instance={instanceId} data-count={behaviors.length}>
      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 4 }}>
        <strong data-testid="inspector-title">
          {instanceId} <span style={{ color: '#6f6f7a' }}>· {proto}</span>
        </strong>
        {onDelete === undefined ? null : (
          <button type="button" data-testid="delete-instance" onClick={() => onDelete(instanceId)}>
            删除
          </button>
        )}
      </div>
      {onGroup === undefined ? null : (
        <div style={{ display: 'flex', gap: 4, paddingBottom: 4 }}>
          <button
            type="button"
            data-testid="group-selection"
            disabled={(shapes?.length ?? 0) < 2}
            title={(shapes?.length ?? 0) < 2 ? '组合需要至少两个实例（draw 同一条）' : '把选中的实例合成一个组'}
            onClick={() => onGroup('group')}
          >
            组合
          </button>
          <button
            type="button"
            data-testid="ungroup-selection"
            disabled={grouped !== true}
            title={grouped === true ? '拆开选中实例所属的组合' : '选中的实例不在任何组里'}
            onClick={() => onGroup('ungroup')}
          >
            解组
          </button>
        </div>
      )}
      {/* 绑定信息（B8c4，draw 的 `#bindInfo` / `#bindBoneName` / `#unbindBtn`）：有绑定才出现。
          每根骨一个 ×，整条一个"全部解绑"——我们的 binds 可以是多根，draw 只有一个。 */}
      {bindList !== undefined && bindList.length > 0 ? (
        <div data-testid="bind-info" style={{ paddingBottom: 4 }}>
          <span style={{ color: '#6f6f7a' }}>已绑定 {bindList.length} 根：</span>
          <span data-testid="bind-bone">{bindList.join('、')}</span>
          <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
            {bindList.map((bone) => (
              <button key={bone} type="button" data-testid={`unbind-${bone}`} title={`把 ${bone} 从实例上摘掉`} onClick={() => onUnbind?.(instanceId, bone)}>
                {bone} ×
              </button>
            ))}
            <button type="button" data-testid="unbind-instance" title="全部解绑（draw 的 #unbindBtn）" onClick={() => onUnbind?.(instanceId, null)}>
              全部解绑
            </button>
          </div>
        </div>
      ) : null}
      {behaviors.map((behavior) => (
        <div key={behavior.bid} data-bid={behavior.bid} style={{ borderTop: '1px solid #1d1d24', padding: '3px 0' }}>
          <button
            type="button"
            data-testid={`block-${behavior.bid}`}
            data-open={bid === behavior.bid ? '1' : '0'}
            style={{ width: '100%', display: 'flex', justifyContent: 'space-between', background: bid === behavior.bid ? '#22222b' : 'transparent', color: 'inherit', border: 0, padding: '2px 0', cursor: 'pointer' }}
            onClick={() => onSelectBid(bid === behavior.bid ? null : behavior.bid)}
          >
            <span>{behavior.action}</span>
            <span style={{ color: '#6f6f7a' }}>
              {behavior.bid} · {behavior.at}s / {behavior.dur}s
            </span>
          </button>
          {bid !== null && bid !== behavior.bid ? null : (
            <div style={{ paddingLeft: 6 }} data-testid={`block-form-${behavior.bid}`}>
              <Field label="at">
                <NumberInput label={`${behavior.bid} at`} testId={`at-${behavior.bid}`} value={behavior.at} min={0} onCommit={(at) => onEdit(clip.id, behavior.bid, { at })} />
              </Field>
              <Field label="dur">
                <NumberInput label={`${behavior.bid} dur`} testId={`dur-${behavior.bid}`} value={behavior.dur} min={0.01} onCommit={(dur) => onEdit(clip.id, behavior.bid, { dur })} />
              </Field>
              <ParamsForm behavior={behavior} onEdit={(patch) => onEdit(clip.id, behavior.bid, patch)} />
            </div>
          )}
        </div>
      ))}
      {status === undefined ? null : (
        <p data-testid="props-status" style={{ color: '#6f6f7a', marginTop: 6 }}>
          {status}
        </p>
      )}
    </div>
  );
}

/** 骨架面板：一根骨的姿态增量。数据里只有 `pose:<骨>` 这一种记法（arch-1.6 H2.2）。 */
function BonePanel({
  clip,
  bone,
  onEdit,
  status,
  path,
  len,
  parent,
  onBone,
  onBind,
  picking,
}: {
  readonly clip: Clip | null;
  readonly bone: string;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  readonly status?: string;
  readonly path: string | null;
  readonly len: number | null;
  readonly parent?: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone?: (path: string, change: BoneEdit) => void;
  /** 进/退绑定拾取（B8c2）；不给就不显示按钮（测试与无骨场景不需要它）。 */
  readonly onBind?: () => void;
  readonly picking?: boolean;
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
      {/* 绑定入口（B8c2，draw 的 `#objBind`）：点了进 bindPick，下一次点实例就是绑。
          文案写清"接下来去点实例"，否则按钮按下去画面没变化，人会以为坏了。 */}
      {onBind === undefined ? null : (
        <button
          type="button"
          data-testid="bone-bind"
          data-on={picking ? '1' : '0'}
          title="进入绑定拾取：然后点画布上的实例，把它绑到这根骨上"
          onClick={onBind}
          style={{
            marginTop: 6,
            background: picking ? '#2c2517' : '#22222b',
            color: 'inherit',
            border: '1px solid #2c2c36',
            borderRadius: 4,
            padding: '2px 10px',
          }}
        >
          {picking ? '点画布上的实例…（Esc 取消）' : '绑定到实例…'}
        </button>
      )}
      {status === undefined ? null : (
        <p data-testid="props-status" style={{ color: '#6f6f7a', marginTop: 6 }}>
          {status}
        </p>
      )}
    </div>
  );
}
