import { describe, expect, it } from 'vitest';
import type { FigProto } from '../../contract/schema/fig.ts';
import type { InstanceView } from '../../contract/types.ts';
import { world } from '../../contract/types.ts';
import { createFig } from '../../runtime/interpreters/fig.ts';

const proto = (bones: FigProto['bones']): FigProto => ({
  kind: 'rig',
  engine: 'fig',
  layers: [{ id: 'layer1', name: '图层 1' }],
  bones,
  parts: [],
});

const view: InstanceView = {
  id: 'A',
  proto: 'rig',
  at: world(0, 0),
  structure: { fore: 15 },
  content: {},
  box: { x: 0, y: 0, w: 10, h: 10 },
  alpha: 1,
  focus: 0,
  depth: 1,
  z: 0,
  spec: {},
};

describe('fig 素材自述 · 骨只读列表', () => {
  it('一根骨一个只读字段，key 用 pose:<骨>，label 优先骨名', () => {
    const material = createFig(proto([
      { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
      { id: 'fore', parent: 'root', x: 10, y: 0, ang: 0, len: 10, name: '前臂' },
    ]));
    const groups = material.inspect?.(view) ?? [];
    expect(groups.map((group) => group.id)).toEqual(['bones']);
    expect(groups[0]?.fields.map((field) => field.key)).toEqual(['pose:root', 'pose:fore']);
    expect(groups[0]?.fields[1]).toMatchObject({
      label: '前臂',
      control: 'boneAngle',
      valuePath: 'state',
      unit: 'deg',
      readOnly: true,
    });
  });

  it('没有骨就不造空组', () => {
    const material = createFig(proto([]));
    expect(material.inspect?.(view)).toEqual([]);
  });
});
