// 程序化素材自述字段的通用属性控件（InspectorGroup[] → React 控件）。
//
// 素材只说“我有哪些字段、什么控件、范围/选项/默认值”，宿主按固定控件渲染；
// 平台不为某个素材写专门 UI。数值格沿用 NumField：输入每个可解析数字立即预览（不写盘），
// 停手 100ms / 失焦 / 回车才提交；Esc 撤预览回基线。
import { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { InspectorField, InspectorGroup } from '../../contract/inspector.ts';
import { NumField } from './NumField.tsx';

type CommitOutcome = boolean | 'preview';

export interface ProcFieldsProps {
  readonly groups: readonly InspectorGroup[];
  readonly spec: Readonly<Record<string, unknown>> | undefined;
  readonly disabled?: boolean;
  readonly onPreview?: (key: string, value: unknown) => void;
  readonly onCommit: (key: string, value: unknown, field: InspectorField) => CommitOutcome;
  readonly onCancel?: () => void;
  readonly onBaseline?: () => void;
}

const UNIT_LABEL: Record<string, string> = { px: 'px', deg: '°', '%': '%', s: 's' };

function effectiveValue(spec: Readonly<Record<string, unknown>> | undefined, field: InspectorField): unknown {
  if (spec !== undefined && Object.prototype.hasOwnProperty.call(spec, field.key)) return spec[field.key];
  return field.default;
}

function unitText(field: InspectorField): string {
  if (field.unit === undefined) return '';
  return UNIT_LABEL[field.unit] ?? field.unit;
}

/** 文本类字段：本地草稿，失焦 / Ctrl+Enter 提交，Esc 放弃。 */
function ProcDraftField({
  value,
  field,
  disabled,
  multiline,
  onCommit,
}: {
  readonly value: unknown;
  readonly field: InspectorField;
  readonly disabled: boolean;
  readonly multiline: boolean;
  readonly onCommit: (next: string) => void;
}) {
  const shown = value === undefined || value === null ? '' : String(value);
  const [draft, setDraft] = useState(shown);
  useEffect(() => {
    setDraft(shown);
  }, [shown]);
  const common = {
    className: multiline ? 'ci-textarea' : undefined,
    'data-testid': `ci-proc-${field.key}`,
    disabled,
    title: field.label,
    value: draft,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
    onBlur: () => {
      if (draft !== shown) onCommit(draft);
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setDraft(shown);
        event.currentTarget.blur();
      }
      if (event.key === 'Enter' && (multiline ? event.ctrlKey || event.metaKey : true)) event.currentTarget.blur();
    },
  };
  return multiline ? <textarea rows={2} {...common} /> : <input type="text" {...common} />;
}

export function ProcFields({ groups, spec, disabled = false, onPreview, onCommit, onCancel, onBaseline }: ProcFieldsProps) {
  const visibleGroups = groups.filter((group) => group.fields.length > 0);
  if (visibleGroups.length === 0) return null;

  return (
    <>
      {visibleGroups.map((group) => (
        <div className="ci-proc-group" key={group.id} data-testid={`ci-proc-${group.id}`}>
          <div className="ci-sec-title">{group.label}</div>
          {group.fields.map((field) => {
            if (field.visibleWhen !== undefined) {
              const gate = group.fields.find((item) => item.key === field.visibleWhen!.key);
              const gateValue = gate === undefined ? undefined : effectiveValue(spec, gate);
              if (gateValue !== field.visibleWhen.equals) return null;
            }
            const value = effectiveValue(spec, field);
            const testId = `ci-proc-${field.key}`;
            const label = (
              <span className="ci-label" title={field.label}>
                {field.label}
              </span>
            );
            const unit = unitText(field);

            if (field.control === 'number') {
              const numeric = typeof value === 'number' && Number.isFinite(value) ? value : Number(value);
              if (!Number.isFinite(numeric)) return null;
              return (
                <div className="ci-proc-row" key={field.key}>
                  {label}
                  <div className="ci-proc-control">
                    <NumField
                      value={numeric}
                      step={field.step ?? 1}
                      min={field.min}
                      max={field.max}
                      disabled={disabled || field.readOnly === true}
                      title={field.label}
                      label={field.label}
                      testId={testId}
                      onPreview={(next) => onPreview?.(field.key, next)}
                      onCommit={(next) => onCommit(field.key, next, field)}
                      onCancel={onCancel}
                      onBaseline={onBaseline}
                    />
                    {unit === '' ? null : <span className="ci-unit">{unit}</span>}
                  </div>
                </div>
              );
            }

            if (field.control === 'select') {
              const current = value === undefined || value === null ? '' : String(value);
              const options = field.options ?? [];
              return (
                <div className="ci-proc-row" key={field.key}>
                  {label}
                  <div className="ci-proc-control">
                    <select
                      data-testid={testId}
                      value={current}
                      disabled={disabled || field.readOnly === true}
                      title={field.label}
                      onChange={(event) => onCommit(field.key, event.target.value, field)}
                    >
                      {options.includes(current) || current === '' ? null : <option value={current}>{current}</option>}
                      {options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            }

            if (field.control === 'color') {
              const current = typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#4da3ff';
              return (
                <div className="ci-proc-row" key={field.key}>
                  {label}
                  <div className="ci-proc-control">
                    <input
                      type="color"
                      data-testid={testId}
                      value={current}
                      disabled={disabled || field.readOnly === true}
                      title={field.label}
                      onChange={(event) => onCommit(field.key, event.target.value, field)}
                    />
                  </div>
                </div>
              );
            }

            if (field.control === 'toggle') {
              return (
                <div className="ci-proc-row" key={field.key}>
                  {label}
                  <div className="ci-proc-control">
                    <input
                      type="checkbox"
                      data-testid={testId}
                      checked={value === true}
                      disabled={disabled || field.readOnly === true}
                      title={field.label}
                      onChange={(event) => onCommit(field.key, event.target.checked, field)}
                    />
                  </div>
                </div>
              );
            }

            if (field.control === 'text' || field.control === 'textarea') {
              return (
                <div className="ci-proc-row ci-proc-row-wide" key={field.key}>
                  {label}
                  <div className="ci-proc-control">
                    <ProcDraftField
                      value={value}
                      field={field}
                      disabled={disabled || field.readOnly === true}
                      multiline={field.control === 'textarea'}
                      onCommit={(next) => {
                        onCommit(field.key, next, field);
                      }}
                    />
                  </div>
                </div>
              );
            }

            // readonly / 其他当前没专门控件的类型：只读显示值，不冒充可编辑。
            return (
              <div className="ci-proc-row" key={field.key}>
                {label}
                <span className="ci-proc-readonly" data-testid={testId}>
                  {value === undefined || value === null ? '—' : String(value)}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}