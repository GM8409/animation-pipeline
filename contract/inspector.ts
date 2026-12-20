// B0b · 实例检查器的字段描述（用户口径：模板 + 字段，素材只自述，不返回 UI）
//
// 这一层只描述“面板上有什么”，不描述“控件长什么样”。控件由 host 的
// `instance-template.ts` / `Inspector.tsx` 按 `control` 渲染；素材新增字段只加描述。
//
// 命名：口语里的“槽位”不叫 slot。draw 的 slot 是废弃的图层分区标签，同名会让
// 下一个读代码的人先想错；这里统一叫 field / group / channel。

export type InspectorChannel = 'stage' | 'overlay' | 'audio';

export type InspectorControl =
  | 'readonly'
  | 'number'
  | 'text'
  | 'textarea'
  | 'select'
  | 'color'
  | 'toggle'
  | 'media'
  | 'boneAngle'
  | 'anchor';

export const INSPECTOR_CONTROLS: readonly InspectorControl[] = [
  'readonly',
  'number',
  'text',
  'textarea',
  'select',
  'color',
  'toggle',
  'media',
  'boneAngle',
  'anchor',
];

/** 字段的值从哪来：实例 spec、实例 content，还是 t 时刻的只读状态。 */
export type InspectorValuePath = 'spec' | 'content' | 'state';

export const INSPECTOR_VALUE_PATHS: readonly InspectorValuePath[] = ['spec', 'content', 'state'];

export interface InspectorField {
  /** spec / content 里的键；state 字段用于只读诊断。 */
  readonly key: string;
  readonly label: string;
  readonly control: InspectorControl;
  readonly valuePath: InspectorValuePath;
  readonly unit?: 'px' | 'deg' | '%' | 's';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly options?: readonly string[];
  /** 素材声明的默认值（例如 code.js 的 spec 默认值表）；实例 spec 没写这个键时面板显示它。 */
  readonly default?: unknown;
  /** 只读字段仍会显示；不要用 disabled 冒充“没有这个字段”。 */
  readonly readOnly?: boolean;
  /** true = 编辑时落 behavior，不落 spec；只对 number 等可动画字段有意义。 */
  readonly animated?: boolean;
  /** 条件显示：同一组内另一个字段等于某值时出现。 */
  readonly visibleWhen?: { readonly key: string; readonly equals: unknown };
}

export interface InspectorGroup {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly InspectorField[];
}

export interface InspectorTemplate {
  readonly channel: InspectorChannel;
  readonly groups: readonly InspectorGroup[];
}
