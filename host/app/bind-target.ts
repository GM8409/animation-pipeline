// 绑定 / 解绑的"此刻是哪一段"换算（2026-12-12 从 `AppShell` 拆出：壳顶到 400 行硬线）
//
// 两条都只做一件事：把"面板里的某个实例 id"换成"此刻播到的那一段 + 实际要写的实例集"。
// 段不能从壳里闭进来——切段之后闭包里的那段就过期了，所以窗口每次现算。
//
// 绑定是实例参数（`arch-1.6:53` 的 `binds` 落 `InstanceView`），所以写入口在这一侧；
// 骨（结构）在原型里，两件事不在同一层。
import { clipAt } from '../../runtime/render.ts';
import type { Stage } from '../../runtime/render.ts';
import type { Scene } from '../store/dispatch.ts';
import { expandGroups } from './session.ts';

/**
 * 写绑定：勾一根骨 = 写一整份 `binds`（`appear.params.binds` 是数组，整份替换）。
 * 实例在组里要**整组一起写**——draw 的 `test_bind_pick_on_group_binds_all_members`：
 * "组合在绑定里就是一个对象"。组展开按对象态语义算，与此刻在哪一态无关。
 */
export function bindAt(
  stage: Stage | null,
  t: number,
  scene: Scene | null,
  bind: (clipId: string, ids: readonly string[], bones: readonly string[]) => Promise<boolean>,
): (id: string, bones: readonly string[]) => void {
  return (id, bones) => {
    const now = stage === null ? null : clipAt(stage, t).clip;
    if (now === null) return;
    const groups = scene?.groups ?? new Map<string, readonly string[]>();
    void bind(now.id, expandGroups('object', [id], groups), bones);
  };
}

/** 摘一根骨（`bone` 为 null = 全解，draw 的 `#unbindBtn`）。同上：段现算。 */
export function unbindAt(
  stage: Stage | null,
  t: number,
  unbind: (clipId: string, id: string, bone: string | null) => Promise<boolean>,
): (id: string, bone: string | null) => void {
  return (id, bone) => {
    const now = stage === null ? null : clipAt(stage, t).clip;
    if (now !== null) void unbind(now.id, id, bone);
  };
}
