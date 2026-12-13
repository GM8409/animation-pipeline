import { describe, expect, it } from 'vitest';
import { commonGroups, fieldsOf, mergeInspector } from '../../host/app/instance-template.ts';

describe('instance-template', () => {
  it('stage：公共组是身份 + 变换，x/y/w/h 都在', () => {
    const template = mergeInspector('stage');
    expect(template.channel).toBe('stage');
    expect(template.groups.map((group) => group.id)).toEqual(['identity', 'transform']);
    expect(fieldsOf(template, 'transform').map((field) => field.key)).toEqual([
      'x', 'y', 'w', 'h', 'rotation', 'alpha', 'depth', 'z',
    ]);
  });

  it('overlay：有 anchor/layout，没有 stage 的 depth', () => {
    const template = mergeInspector('overlay');
    expect(template.groups.map((group) => group.id)).toEqual(['identity', 'layout']);
    expect(fieldsOf(template, 'layout').map((field) => field.key)).toContain('anchor');
    expect(fieldsOf(template, 'layout').map((field) => field.key)).not.toContain('depth');
  });

  it('audio：只有身份 + 音频，不出现 x/y/w/h', () => {
    const template = mergeInspector('audio');
    expect(template.groups.map((group) => group.id)).toEqual(['identity', 'audio']);
    const keys = template.groups.flatMap((group) => group.fields.map((field) => field.key));
    expect(keys).toEqual(expect.arrayContaining(['src', 'gain']));
    expect(keys).not.toEqual(expect.arrayContaining(['x', 'w']));
  });

  it('素材字段组追加在公共组后面', () => {
    const template = mergeInspector('overlay', [
      {
        id: 'text',
        label: '文字',
        fields: [
          { key: 'fontSize', label: '字号', control: 'number', valuePath: 'spec', unit: 'px' },
        ],
      },
    ]);
    expect(template.groups.map((group) => group.id)).toEqual(['identity', 'layout', 'text']);
    expect(fieldsOf(template, 'text')[0]?.key).toBe('fontSize');
  });

  it('group id 冲突直接抛，不静默覆盖公共组', () => {
    expect(() => mergeInspector('stage', [{ id: 'transform', label: 'x', fields: [] }])).toThrow(/group id 重复/);
  });

  it('同组字段 key 冲突直接抛', () => {
    expect(() => mergeInspector('stage', [{
      id: 'text',
      label: '文字',
      fields: [
        { key: 'fontSize', label: '字号', control: 'number', valuePath: 'spec' },
        { key: 'fontSize', label: '字号 2', control: 'number', valuePath: 'spec' },
      ],
    }])).toThrow(/字段重复/);
  });

  it('每次 commonGroups 返回新数组，调用方拼接不会污染下一次', () => {
    const first = commonGroups('stage');
    first.pop();
    expect(commonGroups('stage').map((group) => group.id)).toEqual(['identity', 'transform']);
  });
});
