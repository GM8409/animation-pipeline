// 参数过 schema 的唯一一处（2026-12-15 从 `patch.ts` 抽出来的）。
//
// 改一条块的参数（`patch.ts`）与造一条新块（`patch-add.ts`）都要走同一道关：
// 坞上的控件是按 schema 生成的，但"`move.to` 的 `{mark}` 与 `{x,y}` 互斥"这类跨字段约束
// 只有 schema 知道。两个入口各写一份，就会出现"改能过、加不能过"这种没人能解释的偏差。
import type { Behavior } from '../../contract/schema/behavior.ts';
import { IMPLEMENTED_VERBS, PoseParamsSchema } from '../../contract/schema/verbs.ts';
import type { ImplementedVerb } from '../../contract/schema/verbs.ts';
import { EditError } from './patch.ts';

/**
 * 参数改完必须还能被自己的 schema 读。
 * 报错带 `path` 与 `message`——人改的是 `to.mark`，报错就该指到 `to.mark`。
 */
export function checkedParams(
  action: string,
  params: Readonly<Record<string, unknown>>,
): Behavior['params'] {
  const schema = action.startsWith('pose:')
    ? PoseParamsSchema
    : IMPLEMENTED_VERBS[action as ImplementedVerb];
  if (schema === undefined) {
    throw new EditError(
      `这个动作 ${action} 不在参数表里（IMPLEMENTED_VERBS）：界面上不给它生控件`,
    );
  }
  const parsed = schema.safeParse(params);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') ?? '?';
    throw new EditError(`${action} 的参数改不成：${where} ${issue?.message ?? ''}`.trim());
  }
  return parsed.data as Behavior['params'];
}
