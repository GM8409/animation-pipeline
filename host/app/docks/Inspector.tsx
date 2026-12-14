// B6d · 检查器：**按选中类型分派坞表**（draw 的 010 / 040 / 111 / 112 四张图）
//
//   选中实例 → 实例面板：身份 + 删除 + 行为块列表，点一块展开它的参数
//   什么都没选 → 空态
//
// 2026-12-13：剪辑页不再分派骨架面板。`pose:<骨>` 的只读通道在 `PoseChannels` 里，
// 结构编辑（骨长 / 加删换父 / 绑定）留在绘画台。
//
// 为什么参数控件不手写：控件由 `params.ts` 从 schema 生成（见那个文件的头注释）。
// 这里只做三件事——把字段映射成控件、把改动拼成**整块 params**、把清空翻译成删键。
import { useRef, useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Behavior } from '../../../contract/schema/behavior.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { EnumSelect } from '../../components/atoms/EnumSelect.tsx';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import type { BehaviorPatch } from '../patch.ts';
import type { SubPatch } from '../patch-subs.ts';
import { textBlocksOf } from '../../../runtime/channels.ts';
import { SubPanel } from './SubPanel.tsx';
import type { ParamField } from '../params.ts';
import { eraseAt, paramFields, writeAt } from '../params.ts';
import { ADDABLE_VERBS, VERB_LABEL, isAddableVerb } from '../add-block.ts';
import type { AddableVerb } from '../add-block.ts';

export interface InspectorProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  /** 选中的行为块（检查器第三态）。 */
  readonly bid: string | null;
  readonly onSelectBid: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  /** 加一条行为块；不给就不显示入口（绘画台里没有这个概念）。 */
  readonly onAdd?: (action: AddableVerb) => void;
  /** 删掉选中的这条块（删错 Ctrl+Z 能还原）。 */
  readonly onRemove?: (bid: string) => void;
  readonly onDelete?: (id: string) => void;
  /** 字幕：改 / 删选中的那一句（第四态）。不给就只显示实例面板。 */
  readonly onSubPatch?: (bid: string, patch: SubPatch) => void;
  readonly onSubRemove?: (bid: string) => void;
  /** 播放头在本段内的时刻：字幕面板据此显示"在播"。 */
  readonly at?: number;
  readonly status?: string;
}

export function Inspector(props: InspectorProps) {
  // 第四态：选中的 bid 是一条字幕块（字幕的 bid 与行为的 bid 共用同一个命名空间，先查字幕）。
  const sub = props.clip === null || props.bid === null
    ? undefined
    : textBlocksOf(props.clip).find((block) => block.bid === props.bid);
  if (sub !== undefined && props.onSubPatch !== undefined) {
    return (
      <SubPanel
        block={sub}
        onPatch={(patch) => props.onSubPatch?.(sub.bid, patch)}
        onRemove={props.onSubRemove}
        at={props.at}
        status={props.status}
      />
    );
  }
  if (props.clip === null || props.instanceId === null) {
    return <Empty>点画布上的实例：这里会按"选中什么"换一张表。</Empty>;
  }
  // 换段之后选中还留在会话里（这是对的：来回跳段不该丢选中），但那个实例可能根本不在这一段。
  // 不点明的话，右栏是一张空表、时间轴是一句"没有行为块"，看着像数据丢了。
  if (!props.clip.behaviors.some((behavior) => behavior.id === props.instanceId)) {
    return <Empty>“{props.instanceId}”不在这一段（它在别的段里）：想编辑它就点画布上的实例。</Empty>;
  }
  return <InstancePanel {...props} instanceId={props.instanceId} />;
}

/** 数字输入，但允许空。空 = 这一项没填（从 params 里删掉），不是 0。 */
function MaybeNumber({ field, testId, onCommit }: { field: ParamField; testId: string; onCommit: (value: number | null) => void }) {
  // 草稿用 ref 不用 state：回车那条是 commit() + blur()，blur 会在同一 tick 再 commit 一次，
  // 而 state 还是打字时的值——同一处改动会写两遍盘（`NumberInput` 头注释里有详细因果）。
  const draft = useRef<string | null>(null);
  const current = typeof field.value === 'number' ? field.value : null;
  const text = current === null ? '' : String(current);

  const commit = (): void => {
    const raw = draft.current;
    if (raw === null) return;
    draft.current = null;
    const trimmed = raw.trim();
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
      onChange={(event) => {
        draft.current = event.target.value;
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          draft.current = null;
          event.currentTarget.value = text;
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

/** 「加一块」：选动作 → 落一条块。动作清单来自 `add-block.ts`，不在这儿另写一份。 */
function AddBlockRow({ onAdd }: { readonly onAdd: (action: AddableVerb) => void }) {
  const [verb, setVerb] = useState<AddableVerb>('move');
  return (
    <div data-testid="add-block-row" style={{ display: 'flex', gap: 4, alignItems: 'center', padding: '4px 0' }}>
      <select
        aria-label="新块动作"
        data-testid="add-verb"
        value={verb}
        className="control"
        style={{ flex: 1 }}
        onChange={(event) => setVerb(isAddableVerb(event.target.value) ? event.target.value : 'move')}
      >
        {ADDABLE_VERBS.map((item) => (
          <option key={item} value={item}>
            {VERB_LABEL[item]}
          </option>
        ))}
      </select>
      <button type="button" data-testid="add-block" className="control" onClick={() => onAdd(verb)}>
        加一块
      </button>
      {verb === 'emphasize' ? (
        // `emphasize` 目前只进账本与 `callHash`（`runtime/evaluate.ts` 自注"画面上暂时看不出差别"）。
        // 不说一句的话，人选"强调"、加块、画面纹丝不动，会当成坏了。
        <span data-testid="verb-note" style={{ color: '#8a8a96', fontSize: 11 }}>
          暂无画面
        </span>
      ) : null}
    </div>
  );
}

/** 实例面板：身份、删除、行为块列表；点一块 → 展开它的参数。 */
function InstancePanel({ clip, instanceId, bid, onSelectBid, onEdit, onAdd, onRemove, onDelete, status }: InspectorProps & { readonly instanceId: string }) {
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
      {onAdd === undefined ? null : <AddBlockRow onAdd={onAdd} />}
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
          {bid === behavior.bid ? (
            <div style={{ paddingLeft: 6 }} data-testid={`block-form-${behavior.bid}`}>
              <Field label="at">
                <NumberInput label={`${behavior.bid} at`} testId={`at-${behavior.bid}`} value={behavior.at} min={0} onCommit={(at) => onEdit(clip.id, behavior.bid, { at })} />
              </Field>
              <Field label="dur">
                <NumberInput label={`${behavior.bid} dur`} testId={`dur-${behavior.bid}`} value={behavior.dur} min={0.01} onCommit={(dur) => onEdit(clip.id, behavior.bid, { dur })} />
              </Field>
              <ParamsForm behavior={behavior} onEdit={(patch) => onEdit(clip.id, behavior.bid, patch)} />
              {behavior.action === 'emphasize' || behavior.action === 'point' ? (
                // 这两种动作只进账本（`runtime/evaluate.ts` 有自注），参数改了画面也不动。
                // demo 的 body 段就有一条 `point`、outro 段有一条 `emphasize`：不点明就是"改了没反应"。
                <p data-testid={`no-picture-${behavior.bid}`} style={{ color: '#8a8a96', fontSize: 11, margin: '2px 0' }}>
                  这个动作只记进账本，画面上暂时看不出来
                </p>
              ) : null}
              {onRemove === undefined ? null : (
                <button
                  type="button"
                  data-testid={`del-${behavior.bid}`}
                  onClick={() => onRemove(behavior.bid)}
                  style={{ fontSize: 11, color: '#d16a6a', background: 'transparent', border: '1px solid #3a2a2a', borderRadius: 3, padding: '0 6px', cursor: 'pointer', marginTop: 4 }}
                >
                  删除这块
                </button>
              )}
            </div>
          ) : null}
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

