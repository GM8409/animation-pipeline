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
import type { FadeParams } from '../../../contract/schema/verbs.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { EnumSelect } from '../../components/atoms/EnumSelect.tsx';
import { Field } from '../../components/ui/Field.tsx';
import { NumberField } from '../../components/ui/NumberField.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import type { BehaviorPatch } from '../patch.ts';
import type { SubPatch } from '../patch-subs.ts';
import { textBlocksOf } from '../../../runtime/channels.ts';
import { SubPanel } from './SubPanel.tsx';
import type { ParamField } from '../params.ts';
import { eraseAt, paramFields, writeAt } from '../params.ts';
import { ADDABLE_VERBS, VERB_LABEL, actionLabel, isAddableVerb } from '../add-block.ts';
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
      <span className="pair">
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

/** 存在块两端的渐入 / 渐出：时长 0 = 没有过渡（硬切）；透明度缺省时渐入走 0→1、渐出走 当前→0。 */
function FadePair({ label, kind, fade, onChange }: {
  readonly label: string;
  readonly kind: 'enter' | 'exit';
  readonly fade: FadeParams | undefined;
  readonly onChange: (next: FadeParams | undefined) => void;
}) {
  const dur = fade?.dur ?? 0;
  const pair = fade?.opacity ?? (kind === 'enter' ? [0, 1] : [1, 0]);
  const setPair = (index: 0 | 1, value: number | null): void => {
    if (fade === undefined) return;
    const next: (number | null)[] = [pair[0] ?? null, pair[1] ?? null];
    next[index] = value;
    const lo = next[0] ?? null;
    const hi = next[1] ?? null;
    if (lo === null || hi === null) onChange({ dur: fade.dur });
    else onChange({ dur: fade.dur, opacity: [lo, hi] });
  };
  const fieldOf = (value: number, index: 0 | 1): ParamField => ({
    path: ['opacity', String(index)],
    label: `${label}${index === 0 ? '起始' : '结束'}透明度`,
    kind: 'number',
    value,
    blank: false,
    min: 0,
    max: 1,
  });
  return (
    <div className="ci-fade-pair" data-testid={`fade-${kind}`}>
      <span className={`ci-fade-name ci-fade-name-${kind}`}>{label}</span>
      <span className="ci-fade-cell ci-fade-dur-cell">
        <span className="ci-fade-cap">时长</span>
        <NumberField
          label={`${label}时长`}
          testId={`fade-${kind}-dur`}
          value={dur}
          min={0}
          unit="s"
          onCommit={(value) => {
            if (!(value > 0)) onChange(undefined);
            else onChange({ ...(fade ?? {}), dur: value });
          }}
        />
      </span>
      {fade === undefined ? (
        <span className="ci-fade-none">{kind === 'enter' ? '无（硬出现）' : '无（直接消失）'}</span>
      ) : (
        <span className="ci-fade-cell ci-fade-opacity">
          <span className="ci-fade-cap">透明度</span>
          <span className="pair">
            <MaybeNumber field={fieldOf(pair[0] ?? 0, 0)} testId={`fade-${kind}-0`} onCommit={(value) => setPair(0, value)} />
            <span className="ci-fade-arrow">→</span>
            <MaybeNumber field={fieldOf(pair[1] ?? 1, 1)} testId={`fade-${kind}-1`} onCommit={(value) => setPair(1, value)} />
          </span>
        </span>
      )}
    </div>
  );
}

/** 一个行为块的参数表。改动是**整块 params** 出去（`patch.ts` 里也是整块换）。 */
function ParamsForm({ behavior, onEdit }: { behavior: Behavior; onEdit: (patch: BehaviorPatch) => void }) {
  const [showAll, setShowAll] = useState(false);
  const fields = paramFields(behavior.action, behavior.params);
  const patch = (path: readonly string[], value: unknown): void => {
    const next = value === null ? eraseAt(behavior.params, path) : writeAt(behavior.params, path, value);
    onEdit({ params: next });
  };

  if (fields.length === 0) {
    return <p className="note">“{behavior.action}” 没有参数面板（不在 IMPLEMENTED_VERBS 里）</p>;
  }
  // 面板太长的主因：schema 里所有可选参数（appear 的 scale/rot/opacity/depth、move 的 mark/dx/dy/ease…）
  // 即使没填也各占一行。默认只显示已经填了的；空参数收进「更多参数」，要设时再展开。
  const filled = fields.filter((field) => !field.blank);
  const extras = fields.filter((field) => field.blank);
  const shown = showAll || filled.length === 0 ? fields : filled;
  // 两个数值一起的成对框、文本 / 联合（坐标或落点名）给整行，其余半行两列排。
  const wideOf = (field: ParamField): boolean =>
    field.kind === 'pair' || field.kind === 'text' || field.kind === 'either' || field.label === 'proto';

  return (
    <div className="ci-params-wrap">
      <div className="ci-params" data-testid="params-form">
        {shown.map((field) => (
          <div key={field.label} className={`row ci-pf${wideOf(field) ? ' wide' : ''}`}>
            <span className="ci-pf-label">{field.label}</span>
            <ParamControl field={field} onPatch={patch} />
          </div>
        ))}
      </div>
      {extras.length > 0 && filled.length > 0 ? (
        <button
          type="button"
          className="ci-more"
          data-testid="params-more"
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? '收起空参数' : `更多参数（${extras.length}）`}
        </button>
      ) : null}
    </div>
  );
}

/** 「加一块」：选动作 → 落一条块。动作清单来自 `add-block.ts`，不在这儿另写一份。 */
function AddBlockRow({ onAdd }: { readonly onAdd: (action: AddableVerb) => void }) {
  const [verb, setVerb] = useState<AddableVerb>('move');
  return (
    <div data-testid="add-block-row" className="ci-add-wrap">
      <div className="ci-add">
        <select
          aria-label="新动作类型"
          data-testid="add-verb"
          className="ci-sel"
          value={verb}
          onChange={(event) => setVerb(isAddableVerb(event.target.value) ? event.target.value : 'move')}
        >
          {ADDABLE_VERBS.map((item) => (
            <option key={item} value={item}>
              {VERB_LABEL[item]}
            </option>
          ))}
        </select>
        <button type="button" className="ci-addbtn" data-testid="add-block" onClick={() => onAdd(verb)}>
          添加动作
        </button>
      </div>
      {verb === 'emphasize' ? (
        // `emphasize` 目前只进账本与 `callHash`（`runtime/evaluate.ts` 自注"画面上暂时看不出差别"）。
        // 不说一句的话，人选"强调"、加块、画面纹丝不动，会当成坏了。
        <span data-testid="verb-note" className="note ci-add-note">
          暂无画面
        </span>
      ) : null}
    </div>
  );
}

/** 实例面板：身份 + 「存在」（从出生到消失的整段生命，渐入/渐出贴两端）+ 「动作」（发生在存在区间内）。 */
function InstancePanel({ clip, instanceId, bid, onSelectBid, onEdit, onAdd, onRemove, onDelete, status }: InspectorProps & { readonly instanceId: string }) {
  const behaviors = clip?.behaviors.filter((behavior) => behavior.id === instanceId) ?? [];
  if (clip === null) return <Empty>还没有打开工程。</Empty>;
  if (behaviors.length === 0) return <Empty>“{instanceId}” 这一段里没有行为块：它可能是 carry 进来的（B8）。</Empty>;
  const appear = behaviors.find((behavior) => behavior.action === 'appear');
  const actions = behaviors.filter((behavior) => behavior.action !== 'appear' && behavior.action !== 'vanish');
  const proto = (appear !== undefined && typeof appear.params.proto === 'string' ? appear.params.proto : undefined) ?? '?';
  const timeText = (value: number): string => String(Number(value.toFixed(2)));
  const existOpen = appear !== undefined && bid === appear.bid;
  const enter = appear === undefined ? undefined : (appear.params as { enter?: FadeParams }).enter;
  const exit = appear === undefined ? undefined : (appear.params as { exit?: FadeParams }).exit;

  return (
    <div className="ci-panel" data-testid="props-dock" data-instance={instanceId} data-count={behaviors.length}>
      <div className="ci-head">
        <strong className="ci-title" data-testid="inspector-title">
          <span className="ci-id">{instanceId}</span>
          <span className="ci-proto">{proto}</span>
        </strong>
        {onDelete === undefined ? null : (
          <button type="button" className="pop-btn ci-del-inst" data-testid="delete-instance" onClick={() => onDelete(instanceId)}>
            删除
          </button>
        )}
      </div>

      <section className="ci-section ci-exist-section" data-testid="exist-section">
        <div className="ci-sec-head">
          <span className="ci-sec-title">存在</span>
          <span className="ci-sec-sub">从出现到消失的整段时间</span>
        </div>
        {appear === undefined ? (
          <p className="note ci-carry-note">本段没有新的存在块：承接上一段，整段都在场。</p>
        ) : (
          <div className="ci-block-wrap ci-exist-block" data-bid={appear.bid}>
            <button
              type="button"
              className={`ci-block ci-exist-row srow${existOpen ? ' on' : ''}`}
              data-testid={`block-${appear.bid}`}
              data-open={existOpen ? '1' : '0'}
              onClick={() => onSelectBid(existOpen ? null : appear.bid)}
            >
              <span className="ci-exist-range">
                {timeText(appear.at)}s → {timeText(appear.at + appear.dur)}s
              </span>
              <span className="ci-block-time">存活 {timeText(appear.dur)}s</span>
              <span className="ci-block-bid">{appear.bid}</span>
            </button>
            {existOpen ? (
              <div className="ci-form ci-exist-form" data-testid={`block-form-${appear.bid}`}>
                <div className="ci-times">
                  <Field label="出生时刻">
                    <NumberField label={`${appear.bid} at`} testId={`at-${appear.bid}`} value={appear.at} min={0} onCommit={(at) => onEdit(clip.id, appear.bid, { at })} />
                  </Field>
                  <Field label="存在时长">
                    <NumberField label={`${appear.bid} dur`} testId={`dur-${appear.bid}`} value={appear.dur} min={0.01} onCommit={(dur) => onEdit(clip.id, appear.bid, { dur })} />
                  </Field>
                </div>
                <div className="ci-fades" data-testid={`exist-fades-${appear.bid}`}>
                  <FadePair
                    label="渐入"
                    kind="enter"
                    fade={enter}
                    onChange={(next) => onEdit(clip.id, appear.bid, { params: next === undefined ? eraseAt(appear.params, ['enter']) : writeAt(appear.params, ['enter'], next) })}
                  />
                  <FadePair
                    label="渐出"
                    kind="exit"
                    fade={exit}
                    onChange={(next) => onEdit(clip.id, appear.bid, { params: next === undefined ? eraseAt(appear.params, ['exit']) : writeAt(appear.params, ['exit'], next) })}
                  />
                </div>
                <div className="ci-subhead">实例参数</div>
                <ParamsForm behavior={appear} onEdit={(patch) => onEdit(clip.id, appear.bid, patch)} />
              </div>
            ) : (
              <div className="ci-exist-brief" data-testid="exist-brief">
                <span>渐入 {enter === undefined ? '硬出现' : `${timeText(enter.dur)}s`}</span>
                <span>渐出 {exit === undefined ? '无' : `${timeText(exit.dur)}s`}</span>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="ci-section ci-actions-section" data-testid="actions-section">
        <div className="ci-sec-head">
          <span className="ci-sec-title">动作</span>
          <span className="ci-sec-count">{actions.length}</span>
          <span className="ci-sec-sub">发生在存在区间内</span>
        </div>
        <div className="ci-blocks">
          {actions.map((behavior) => (
            <div key={behavior.bid} data-bid={behavior.bid} className="ci-block-wrap">
              <button
                type="button"
                className={`ci-block srow${bid === behavior.bid ? ' on' : ''}`}
                data-testid={`block-${behavior.bid}`}
                data-open={bid === behavior.bid ? '1' : '0'}
                onClick={() => onSelectBid(bid === behavior.bid ? null : behavior.bid)}
              >
                <span className="ci-block-act">{actionLabel(behavior.action)}</span>
                <span className="ci-block-bid">{behavior.bid}</span>
                <span className="ci-block-time">
                  {timeText(behavior.at)} → {timeText(behavior.at + behavior.dur)}s
                </span>
              </button>
              {bid === behavior.bid ? (
                <div className="ci-form" data-testid={`block-form-${behavior.bid}`}>
                  <div className="ci-times">
                    <Field label="起点">
                      <NumberField label={`${behavior.bid} at`} testId={`at-${behavior.bid}`} value={behavior.at} min={0} onCommit={(at) => onEdit(clip.id, behavior.bid, { at })} />
                    </Field>
                    <Field label="时长">
                      <NumberField label={`${behavior.bid} dur`} testId={`dur-${behavior.bid}`} value={behavior.dur} min={0.01} onCommit={(dur) => onEdit(clip.id, behavior.bid, { dur })} />
                    </Field>
                  </div>
                  <ParamsForm behavior={behavior} onEdit={(patch) => onEdit(clip.id, behavior.bid, patch)} />
                  {behavior.action === 'emphasize' || behavior.action === 'point' ? (
                    // 这两种动作只进账本（`runtime/evaluate.ts` 有自注），参数改了画面也不动。
                    // demo 的 body 段就有一条 `point`、outro 段有一条 `emphasize`：不点明就是"改了没反应"。
                    <p data-testid={`no-picture-${behavior.bid}`} className="note ci-note">
                      这个动作只记进账本，画面上暂时看不出来
                    </p>
                  ) : null}
                  {onRemove === undefined ? null : (
                    <div className="ci-form-foot">
                      <button
                        type="button"
                        className="pop-btn ci-del-block"
                        data-testid={`del-${behavior.bid}`}
                        onClick={() => onRemove(behavior.bid)}
                      >
                        删除动作
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ))}
          {actions.length === 0 ? <p className="note ci-empty-actions">存在期间保持静止，还没有动作。</p> : null}
        </div>
        {onAdd === undefined ? null : <AddBlockRow onAdd={onAdd} />}
      </section>

      {status === undefined ? null : (
        <p data-testid="props-status" className="note ci-status">
          {status}
        </p>
      )}
    </div>
  );
}

