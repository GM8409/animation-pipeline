// B0b · 实例检查器：channel 公共模板 + 素材自述字段
//
// 三条边界：
//   1. 公共字段由宿主给，素材不许重写（文字/音频不该各自造一份 x/y/w/h）；
//   2. 素材只返回字段描述，不返回 React/DOM；
//   3. 字段 key 与 group id 在同一模板内唯一，冲突直接抛，不静默覆盖。
//
// 这里不读 store、不碰 DOM，只做纯数据拼装；Inspector.tsx 负责把字段变成控件。
import type {
  InspectorChannel,
  InspectorField,
  InspectorGroup,
  InspectorTemplate,
} from '../../contract/inspector.ts';

const identity = (channel: InspectorChannel): InspectorGroup => ({
  id: 'identity',
  label: '身份',
  fields: [
    { key: 'id', label: 'id', control: 'readonly', valuePath: 'state' },
    { key: 'proto', label: 'proto', control: 'readonly', valuePath: 'state' },
    { key: 'channel', label: 'channel', control: 'readonly', valuePath: 'state' },
    { key: 'lifecycle', label: '生命周期', control: 'readonly', valuePath: 'state' },
  ],
});

const stageGroups = (): InspectorGroup[] => [
  identity('stage'),
  {
    id: 'transform',
    label: '变换',
    fields: [
      { key: 'x', label: 'x', control: 'number', valuePath: 'state', unit: 'px', animated: true },
      { key: 'y', label: 'y', control: 'number', valuePath: 'state', unit: 'px', animated: true },
      { key: 'w', label: 'w', control: 'number', valuePath: 'state', unit: 'px', min: 0, animated: true },
      { key: 'h', label: 'h', control: 'number', valuePath: 'state', unit: 'px', min: 0, animated: true },
      { key: 'rotation', label: '旋转', control: 'number', valuePath: 'state', unit: 'deg', animated: true },
      { key: 'alpha', label: '透明度', control: 'number', valuePath: 'state', unit: '%', min: 0, max: 1, step: 0.01, animated: true },
      { key: 'depth', label: '视差层', control: 'number', valuePath: 'state', min: 0, max: 1, step: 0.01, animated: true },
      { key: 'z', label: 'z', control: 'number', valuePath: 'state', animated: true },
    ],
  },
];

const overlayGroups = (): InspectorGroup[] => [
  identity('overlay'),
  {
    id: 'layout',
    label: '布局',
    fields: [
      { key: 'anchor', label: '锚点', control: 'anchor', valuePath: 'spec' },
      { key: 'x', label: 'x', control: 'number', valuePath: 'state', unit: 'px', animated: true },
      { key: 'y', label: 'y', control: 'number', valuePath: 'state', unit: 'px', animated: true },
      { key: 'w', label: 'w', control: 'number', valuePath: 'state', unit: 'px', min: 0, animated: true },
      { key: 'h', label: 'h', control: 'number', valuePath: 'state', unit: 'px', min: 0, animated: true },
      { key: 'z', label: 'z', control: 'number', valuePath: 'state', animated: true },
      { key: 'alpha', label: '透明度', control: 'number', valuePath: 'state', unit: '%', min: 0, max: 1, step: 0.01, animated: true },
    ],
  },
];

const audioGroups = (): InspectorGroup[] => [
  identity('audio'),
  {
    id: 'audio',
    label: '音频',
    fields: [
      { key: 'src', label: '源文件', control: 'media', valuePath: 'spec' },
      { key: 'gain', label: '音量', control: 'number', valuePath: 'state', unit: '%', min: 0, max: 1, step: 0.01, animated: true },
      { key: 'fadeIn', label: '淡入', control: 'number', valuePath: 'spec', unit: 's', min: 0 },
      { key: 'fadeOut', label: '淡出', control: 'number', valuePath: 'spec', unit: 's', min: 0 },
      { key: 'loop', label: '循环', control: 'toggle', valuePath: 'spec' },
    ],
  },
];

/** channel 的公共组。每次返回新数组，调用方可以安全拼接。 */
export function commonGroups(channel: InspectorChannel): InspectorGroup[] {
  if (channel === 'stage') return stageGroups();
  if (channel === 'overlay') return overlayGroups();
  return audioGroups();
}

function assertUnique(groups: readonly InspectorGroup[]): void {
  const groupIds = new Set<string>();
  for (const group of groups) {
    if (groupIds.has(group.id)) throw new Error(`检查器 group id 重复：${group.id}`);
    groupIds.add(group.id);
    const keys = new Set<string>();
    for (const field of group.fields) {
      if (keys.has(field.key)) throw new Error(`检查器字段重复：${group.id}.${field.key}`);
      keys.add(field.key);
    }
  }
}

/**
 * 拼出完整模板：公共组在前，素材组在后。
 * 素材组必须自己起不与公共组冲突的 id（例如 `text` / `caption`），冲突直接抛。
 */
export function mergeInspector(
  channel: InspectorChannel,
  materialGroups: readonly InspectorGroup[] = [],
): InspectorTemplate {
  const groups = [...commonGroups(channel), ...materialGroups];
  assertUnique(groups);
  return { channel, groups };
}

/** 给 Inspector 的便利入口：按 group id 找字段。 */
export function fieldsOf(template: InspectorTemplate, groupId: string): readonly InspectorField[] {
  return template.groups.find((group) => group.id === groupId)?.fields ?? [];
}
