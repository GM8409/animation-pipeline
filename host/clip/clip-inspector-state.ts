// ClipInspector 的纯派生逻辑：IK 状态文案、姿态模式文案、选中关键帧详情、卡片色值回退。
// 抽出来锁定文案与判定语义，组件只负责读派生结果与画 JSX。
import type { ClipInstance, CoreCard, CoreEase } from '../../contract/schema/clip-core.ts';
import { coreEasesAt, coreKeyChannels, coreKeyTimes } from '../../contract/core-motion.ts';
import type { CoreKeyChannel } from '../../contract/core-motion.ts';

export interface InspectorKeyDetail {
  readonly keys: number[];
  readonly keySel: number | null;
  readonly keyAt: (key: number) => boolean;
  readonly keyIsLast: boolean;
  readonly keyChannels: CoreKeyChannel[];
  readonly keyEaseValue: CoreEase | 'mixed';
}

/** 选中的关键帧必须真的存在（拖动 / 删除 / 重读之后旧时刻可能已经不在）；≤1e-6 视为同一帧。 */
export function inspectorKeyDetailOf(instance: ClipInstance, selectedKey: number | null): InspectorKeyDetail {
  const keys = coreKeyTimes(instance);
  const keySel =
    selectedKey !== null && keys.some((key) => Math.abs(key - selectedKey) <= 1e-6) ? selectedKey : null;
  const keyAt = (key: number): boolean => keySel !== null && Math.abs(key - keySel) <= 1e-6;
  const lastKey = keys.length > 0 ? keys[keys.length - 1] : undefined;
  const keyIsLast = keySel !== null && lastKey !== undefined && Math.abs(keySel - lastKey) <= 1e-6;
  const keyChannels = keySel === null ? [] : coreKeyChannels(instance, keySel);
  const keyEases = keySel === null ? [] : coreEasesAt(instance, keySel);
  const keyEaseValue = keyEases.length === 1 ? keyEases[0]! : 'mixed';
  return { keys, keySel, keyAt, keyIsLast, keyChannels, keyEaseValue };
}

export interface IkLike {
  readonly enabled?: boolean;
  readonly chain: readonly string[];
}

/** 骨姿态区「自动 IK / 成链」状态文案：链来自原型时先报链；原型关了 IK 优先于自动 IK 开关口径。 */
export function ikStatusOf(ik: IkLike | undefined, autoIk: boolean): string {
  if (ik !== undefined) {
    const chain = `IK 链：${ik.chain.join(' → ')}`;
    if (ik.enabled === false) return `${chain}（原型里已关）`;
    return autoIk ? chain : `${chain}（自动 IK 已关）`;
  }
  return autoIk ? '自动成链：拖骨链末端整链解算' : 'FK：拖骨只转单骨';
}

/** 姿态区模式提示：自动落帧优先；否则按静态 / 当前有帧 / 未落帧预览区分。 */
export function poseModeLabelOf(autoKey: boolean, staticPose: boolean, hasKey: boolean): string {
  if (autoKey) return hasKey ? '正在改这一帧（自动落帧）' : '自动落帧（改数值即写帧）';
  if (staticPose) return '自由变换（无关键帧）';
  return hasKey ? '正在改这一帧' : '预览，未落帧';
}

/** 卡片填充 / 描边颜色控件的 hex 值：非法颜色回退到控件默认色。 */
export function cardColorHexOf(card: CoreCard | undefined): { readonly fill: string; readonly border: string } {
  const fill = card !== undefined && /^#[0-9a-f]{6}$/i.test(card.fill) ? card.fill : '#24364c';
  const border =
    card !== undefined && /^#[0-9a-f]{6}$/i.test(card.borderColor) ? card.borderColor : '#5c84a9';
  return { fill, border };
}