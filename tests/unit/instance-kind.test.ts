// 实例 kind 判别表：card / text / proto 三种形态的唯一口径与标签。
import { describe, expect, it } from 'vitest';
import type { ClipInstance } from '../../contract/schema/clip-core.ts';
import {
  INSTANCE_KIND_LABEL,
  instanceKindOf,
  instanceLabelOf,
  intrinsicDataOf,
  type InstanceKind,
} from '../../contract/schema/instance-kind.ts';

const inst = (patch: Partial<ClipInstance>): ClipInstance => ({ id: 'i', proto: '', ...patch }) as ClipInstance;

describe('instance-kind 判别表', () => {
  it('card / text / proto 三态判别与自身数据取出', () => {
    const card = inst({ card: { width: 10, height: 10, radius: 0, fill: '#fff' } as ClipInstance['card'] });
    const text = inst({ text: { content: 'hi' } as ClipInstance['text'] });
    const proto = inst({ proto: 'arm' });
    expect(instanceKindOf(card)).toBe('card');
    expect(instanceKindOf(text)).toBe('text');
    expect(instanceKindOf(proto)).toBe('proto');
    expect(intrinsicDataOf(card)?.kind).toBe('card');
    expect(intrinsicDataOf(text)?.kind).toBe('text');
    expect(intrinsicDataOf(proto)).toBeNull();
  });

  it('标签：固有实例用固定标签，原型实例显示原型 kind', () => {
    expect(instanceLabelOf(inst({ card: {} as ClipInstance['card'] }))).toBe('卡片');
    expect(instanceLabelOf(inst({ text: {} as ClipInstance['text'] }))).toBe('文字');
    expect(instanceLabelOf(inst({ proto: 'arm' }))).toBe('arm');
  });

  it('INSTANCE_KIND_LABEL 覆盖全部 InstanceKind', () => {
    const kinds: InstanceKind[] = ['card', 'text', 'proto'];
    expect(Object.keys(INSTANCE_KIND_LABEL).sort()).toEqual([...kinds].sort());
  });
});