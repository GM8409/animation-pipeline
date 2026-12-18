// 通用 dock 操作区：把一组按钮按「当前可用 / 置灰」自动分成两个可折叠分区。
//
// - 活动操作：enabled 的按钮，默认展开；
// - 不可选操作：disabled 的按钮，默认收起；展开后仍可看灰色按钮和原因。
// 原按钮组顺序保留（同一组的按钮放同一个 `.btns` 行），只按可用性过滤。
import type { ReactNode } from 'react';
import { DockSection } from './DockSection.tsx';

export interface DockAction {
  readonly id: string;
  readonly label: ReactNode;
  /** 默认 true。 */
  readonly enabled?: boolean;
  /** 禁用原因（按钮 title 优先用它）。 */
  readonly reason?: string;
  /** 可用时的 title。 */
  readonly title?: string;
  readonly testId?: string;
  /** 对应原按钮的 `data-state`（如绑定拾取中的 active）。 */
  readonly dataState?: string;
  /** 对应原按钮的 `data-on="1"`（如 IK 开）。 */
  readonly dataOn?: boolean;
  readonly className?: string;
  readonly onClick?: () => void;
}

export interface DockActionGroup {
  readonly id?: string;
  readonly actions: readonly DockAction[];
}

export interface DockActionsProps {
  readonly groups: readonly DockActionGroup[];
  /** 两个分区 testid 的前缀：`${testIdPrefix}-active` / `${testIdPrefix}-disabled`。 */
  readonly testIdPrefix: string;
  readonly activeTitle?: string;
  readonly disabledTitle?: string;
}

function ActionButton({ action }: { readonly action: DockAction }) {
  const enabled = action.enabled !== false;
  const title = enabled
    ? (action.title ?? (action.reason === undefined || action.reason === '' ? undefined : action.reason))
    : (action.reason !== undefined && action.reason !== '' ? action.reason : action.title);
  return (
    <button
      type="button"
      className={action.className}
      data-testid={action.testId}
      data-state={action.dataState}
      data-on={action.dataOn === true ? '1' : undefined}
      disabled={!enabled}
      title={title}
      onClick={enabled ? action.onClick : undefined}
    >
      {action.label}
    </button>
  );
}

function splitGroups(groups: readonly DockActionGroup[], wantEnabled: boolean): { readonly id: string; readonly actions: readonly DockAction[] }[] {
  const out: { readonly id: string; readonly actions: readonly DockAction[] }[] = [];
  groups.forEach((group, index) => {
    const actions = group.actions.filter((action) => (action.enabled !== false) === wantEnabled);
    if (actions.length > 0) out.push({ id: group.id ?? `group-${index}`, actions });
  });
  return out;
}

function ActionRows({ groups }: { readonly groups: readonly { readonly id: string; readonly actions: readonly DockAction[] }[] }) {
  return (
    <>
      {groups.map((group) => (
        <div className="btns" key={group.id}>
          {group.actions.map((action) => <ActionButton key={action.id} action={action} />)}
        </div>
      ))}
    </>
  );
}

export function DockActions({
  groups,
  testIdPrefix,
  activeTitle = '活动操作',
  disabledTitle = '不可选操作',
}: DockActionsProps) {
  const active = splitGroups(groups, true);
  const disabled = splitGroups(groups, false);
  const activeCount = active.reduce((sum, group) => sum + group.actions.length, 0);
  const disabledCount = disabled.reduce((sum, group) => sum + group.actions.length, 0);
  return (
    <>
      {activeCount === 0 ? null : (
        <DockSection title={activeTitle} count={activeCount} defaultOpen testId={`${testIdPrefix}-active`}>
          <ActionRows groups={active} />
        </DockSection>
      )}
      {disabledCount === 0 ? null : (
        <DockSection title={disabledTitle} count={disabledCount} defaultOpen={false} testId={`${testIdPrefix}-disabled`}>
          <ActionRows groups={disabled} />
        </DockSection>
      )}
    </>
  );
}