// B8c2 · 绑定的纯函数补丁（把实例挂到骨上 / 摘下来）
//
// draw 的事实（`tests/studio/test_skeleton.py`）：
//   · 绑定是**实例属性**：`shape.binds = [boneId]`，不是一条动作（`test_instances_are_not_selectable_until_bind_pick`）；
//   · 点组成员绑整组（`test_bind_pick_on_group_binds_all_members`）：所以绑定的入口吃"一组 id"，
//     展开在调用方（按对象态语义展开，见 `session.expandGroups`）；
//   · 删骨自动解绑（`test_pose_deforms_bound_instance_and_unbind_restores` 里 `deleteBone` 返回 `unbound`）。
//
// 我们的对应物是 `appear.params.binds`（B8b 已落）。绑定只能挂在"出生那一刻"：
// 没有 `appear` 的实例在本段里根本不存在，给它写 binds 也读不到。
import type { Clip } from '../../contract/schema/clip.ts';

export class BindError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BindError';
  }
}

const sameList = (a: readonly string[] | undefined, b: readonly string[]): boolean =>
  a !== undefined && a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * 把这些实例绑到 `bones` 上（一条 `/op`，一次改完）。
 *
 * `bones` 空数组 = 解绑（draw 的 `binds: null` 与 `binds: []` 在我们这里同义：都不驱动）。
 * 一个实例都没有 `appear` 时抛错——静默跳过会让用户以为"点了就绑上了"。
 */
export function bindInstances(clip: Clip, ids: readonly string[], bones: readonly string[]): Clip {
  const wanted = new Set(ids);
  if (wanted.size === 0) throw new BindError('没有要绑定的实例');

  const missing: string[] = [];
  let changed = false;
  const behaviors = clip.behaviors.map((behavior) => {
    if (!wanted.has(behavior.id) || behavior.action !== 'appear') return behavior;
    const params = behavior.params as { binds?: string[] };
    if (sameList(params.binds, bones)) return behavior;
    changed = true;
    return { ...behavior, params: { ...params, binds: [...bones] } };
  });
  for (const id of wanted) {
    if (!clip.behaviors.some((behavior) => behavior.id === id && behavior.action === 'appear')) missing.push(id);
  }
  if (missing.length > 0) {
    throw new BindError(`这些实例在这一段没有 appear，绑定无处可挂：${missing.join(' / ')}`);
  }
  // 没变化就原样返回：调用方可以据此跳过写盘（拖动/连点不该刷出一串同内容的 `/op`）。
  return changed ? { ...clip, behaviors } : clip;
}

/** 这些实例现在绑了哪些骨（读第一条 `appear`；没有 appear 就是"没绑"）。 */
export function bindsOf(clip: Clip, id: string): readonly string[] {
  const appear = clip.behaviors.find((behavior) => behavior.id === id && behavior.action === 'appear');
  const params = appear?.params as { binds?: string[] } | undefined;
  return params?.binds ?? [];
}

/** 解绑同一实例上的一根骨（B8c4 的"逐行解绑"与"删骨自动解绑"共用）。 */
export function dropBind(clip: Clip, ids: readonly string[], bone: string): Clip {
  const wanted = new Set(ids);
  let changed = false;
  const behaviors = clip.behaviors.map((behavior) => {
    if (!wanted.has(behavior.id) || behavior.action !== 'appear') return behavior;
    const params = behavior.params as { binds?: string[] };
    const list = params.binds ?? [];
    if (!list.includes(bone)) return behavior;
    changed = true;
    const rest = list.filter((item) => item !== bone);
    return { ...behavior, params: { ...params, binds: rest } };
  });
  return changed ? { ...clip, behaviors } : clip;
}
