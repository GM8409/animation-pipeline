// 删骨时 clip 侧还剩什么：`pose:<骨>` 轨道（B8e，2026-12-12 起只剩这一件事）
//
// 这里原本还管"绑定的实例属性"（`appear.params.binds`：bindInstances / bindsOf / dropBind /
// dropBoneRefs）。那套在 2026-12-12 整体撤掉：绑定是**素材**的事实——draw 的 `shape.binds`
// 其实是 shape（我们这里的 `Part`）自己的字段，剪辑侧不该出现骨名。见 `contract/schema/fig.ts`
// 的 `Part.bone` 与 `runtime/interpreters/fig-struct.ts` 的 `bindPartOf`。
//
// 于是"删骨"在 clip 侧的清理只剩一类：指向这根骨的姿态轨道。绑在骨上的部件由
// `deleteBoneOf` 解绑（原型里改），不需要跨文件扫全段。
import type { Clip } from '../../contract/schema/clip.ts';

/**
 * 删骨时清掉所有指向这根骨的姿态轨道（B8d4：K 轨没清，渲染会明确报"原型没有这根骨"，
 * 整帧不出）。
 *
 * 仍要**扫全段**（调用方 `useBoneDelete` 传全部 clip）：原型跨段共享，只清当前段的话，
 * 别的段会留一条指向空气的轨道，`buildStage` 抛错、整份工程建不出舞台。
 */
export function dropBoneTracks(clip: Clip, bone: string): { readonly clip: Clip; readonly tracks: number } {
  const poseTag = `pose:${bone}`;
  const behaviors = clip.behaviors.filter((behavior) => behavior.action !== poseTag);
  const tracks = clip.behaviors.length - behaviors.length;
  // 没引用就原样返回：调用方据此跳过写盘（别刷空 `/op`）。
  return tracks === 0 ? { clip, tracks } : { clip: { ...clip, behaviors }, tracks };
}
