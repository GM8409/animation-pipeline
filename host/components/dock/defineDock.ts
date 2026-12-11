// B3c · 坞的登记形状（arch-4 G7）：一个坞 = 一条登记
//
// `requires` 替掉散在各处的 `if (!selected) return`：壳统一管空态与开合，
// 坞只管"有数据时长什么样"。
//
// 为什么不照抄 draw 的 `{id,title,enable,run}`（dockOps）：那套是"给一段既有 DOM 挂行为"，
// 我们是"给一个组件一条登记"。形状不同就不硬套，只借它的分工（壳管开合、坞管内容）。
import type { ComponentType } from 'react';

export type DockRequires = 'none' | 'instance' | 'project';

export interface DockSpec<P = Record<string, never>> {
  readonly id: string;
  readonly title: string;
  /** 没有满足条件时，壳显示空态而不是挂载组件。 */
  readonly requires: DockRequires;
  readonly Component: ComponentType<P>;
  /** 空态话术：说下一步做什么，不是"无"。 */
  readonly emptyHint: string;
}

/** 只做类型收敛，不做加工——登记表要是能被"加工"，`requires` 就又有第二个判据了。 */
export function defineDock<P>(spec: DockSpec<P>): DockSpec<P> {
  return spec;
}
