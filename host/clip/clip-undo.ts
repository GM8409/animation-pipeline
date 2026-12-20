// 剪辑区的客户端撤销栈：把「片段写盘」和「工程写盘（拍点 / 画幅 / fps / 片段登记…）」排成同一条时间线。
//
// 为什么需要它：`useClip` 的撤销只认当前片段的 writer `.bak`，而拍点等工程级编辑写的是
// `project.json`，两边各撤各的会发生在拍点上按 Ctrl+Z 却去撤 `clips/*.json` 的错配。
// 这里只存纯数据与栈操作（可单测）：project 步存「写之前那份 Project」快照，clip 步只存一个
// 标记（片段撤销仍走 `useClip.undo()` 的 writer `.bak`）。按最后写盘顺序后进先出。
import type { Project } from '../../contract/schema/project.ts';

export type ClipUndoStep =
  | { readonly kind: 'project'; readonly label: string; readonly before: Project }
  | { readonly kind: 'clip'; readonly file: string };

/** 最多留多少步：与 host/app/history.ts 的 MAX_STEPS 同量级，足够一次讲解编辑连撤。 */
export const CLIP_UNDO_MAX = 30;

export function pushUndoStep(stack: readonly ClipUndoStep[], step: ClipUndoStep): ClipUndoStep[] {
  const next = [...stack, step];
  return next.length > CLIP_UNDO_MAX ? next.slice(next.length - CLIP_UNDO_MAX) : next;
}

export function topUndoStep(stack: readonly ClipUndoStep[]): ClipUndoStep | null {
  return stack.length === 0 ? null : (stack[stack.length - 1] ?? null);
}

/** 按对象身份移除指定一步（撤销异步写盘期间可能有别的步入栈，不能盲删栈顶）。 */
export function dropUndoStep(stack: readonly ClipUndoStep[], step: ClipUndoStep): ClipUndoStep[] {
  const index = stack.lastIndexOf(step);
  if (index < 0) return [...stack];
  return [...stack.slice(0, index), ...stack.slice(index + 1)];
}

/** 工程快照要脱离 React 不可变引用：深拷一份纯 JSON（Project 本来就只有 JSON 值）。 */
export function cloneProject(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

/** 键顺序无关的稳定序列化：schema 校验回来的对象键序可能不同，不能因此把 no-op 记成一步。 */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sameProject(a: Project, b: Project): boolean {
  return stableJson(a) === stableJson(b);
}

/** 给撤销回执一个能看懂的短标签；拍点只改了 `beats` 时明确说拍点。 */
export function projectEditLabel(before: Project, after: Project): string {
  if (stableJson(before.beats ?? null) !== stableJson(after.beats ?? null)) return '拍点';
  if (stableJson(before.clips) !== stableJson(after.clips)) return '片段列表';
  return '工程属性';
}