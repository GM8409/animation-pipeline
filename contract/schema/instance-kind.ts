// 实例形态（card / text / proto）的唯一判别与标签口径：schema 已保证 text 与 card 互斥、且不与 proto 并存，
// 消费方按 kind 查询，不再各自手写 `instance.card !== undefined ? … : instance.text !== undefined ? … : proto`。
// 新加一种实例时先在这里登记标签与判别规则，再把渲染 / 包围盒 / 面板接上。
import type { ClipInstance, CoreCard, CoreText } from './clip-core.ts';

export type InstanceKind = 'card' | 'text' | 'proto';

/** 每类实例的可读短名（固有实例固定标签；proto 实例展示绑定的原型 kind，这里给兜底标签）。 */
export const INSTANCE_KIND_LABEL = {
  card: '卡片',
  text: '文字',
  proto: '原型',
} as const satisfies Record<InstanceKind, string>;

/** 这是哪一种实例：固有卡片 / 固有文字框 / 绑原型的实例。 */
export function instanceKindOf(instance: Pick<ClipInstance, 'card' | 'text'>): InstanceKind {
  if (instance.card !== undefined) return 'card';
  if (instance.text !== undefined) return 'text';
  return 'proto';
}

/** 固有实例（card / text）的自身数据；绑原型的实例返回 null。 */
export type IntrinsicData =
  | { readonly kind: 'card'; readonly data: CoreCard }
  | { readonly kind: 'text'; readonly data: CoreText };

export function intrinsicDataOf(instance: Pick<ClipInstance, 'card' | 'text'>): IntrinsicData | null {
  if (instance.card !== undefined) return { kind: 'card', data: instance.card };
  if (instance.text !== undefined) return { kind: 'text', data: instance.text };
  return null;
}

/** 时间轴块 / 检查器里显示的实例名：固有实例用固定标签，原型实例显示绑定的原型 kind。 */
export function instanceLabelOf(instance: Pick<ClipInstance, 'card' | 'text' | 'proto'>): string {
  const kind = instanceKindOf(instance);
  return kind === 'proto' ? instance.proto : INSTANCE_KIND_LABEL[kind];
}