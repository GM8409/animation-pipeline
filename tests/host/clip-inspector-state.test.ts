// ClipInspector 纯派生锁定：选中关键帧有效性 / 末帧 / 混合过渡、IK 与模式文案、卡片色值回退。
import { describe, expect, it } from 'vitest';
import type { ClipInstance, CoreCard } from '../../contract/schema/clip-core.ts';
import { cardColorHexOf, ikStatusOf, inspectorKeyDetailOf, poseModeLabelOf } from '../../host/clip/clip-inspector-state.ts';

function instanceWithMotion(): ClipInstance {
  return {
    id: 'a',
    existence: { at: 0, dur: 3 },
    motion: {
      base: {
        x: [
          { t: 0, v: 1, ease: 'linear' },
          { t: 2, v: 3, ease: 'hold' },
        ],
        y: [
          { t: 2, v: 4, ease: 'inOut' },
        ],
      },
    },
  } as unknown as ClipInstance;
}

describe('inspectorKeyDetailOf', () => {
  it('选中存在的帧：分出通道值、ease 与是否末帧', () => {
    const detail = inspectorKeyDetailOf(instanceWithMotion(), 2);
    expect(detail.keys).toEqual([0, 2]);
    expect(detail.keySel).toBe(2);
    expect(detail.keyChannels.map((c) => [c.label, c.v])).toEqual([
      ['x', 3],
      ['y', 4],
    ]);
    expect(detail.keyEaseValue).toBe('mixed');
    expect(detail.keyIsLast).toBe(true);
    expect(detail.keyAt(2)).toBe(true);
    expect(detail.keyAt(2 + 5e-7)).toBe(true);
    expect(detail.keyAt(0)).toBe(false);
  });

  it('未选 / 选中不存在的帧：都视为无选中', () => {
    const none = inspectorKeyDetailOf(instanceWithMotion(), null);
    expect(none.keySel).toBeNull();
    expect(none.keyIsLast).toBe(false);
    expect(none.keyChannels).toEqual([]);
    expect(none.keyEaseValue).toBe('mixed');
    expect(none.keyAt(2)).toBe(false);

    const stale = inspectorKeyDetailOf(instanceWithMotion(), 1.25);
    expect(stale.keySel).toBeNull();
    expect(stale.keyIsLast).toBe(false);
  });

  it('单 ease 帧直接显示该 ease；首帧不是末帧', () => {
    const detail = inspectorKeyDetailOf(instanceWithMotion(), 0);
    expect(detail.keyEaseValue).toBe('linear');
    expect(detail.keyIsLast).toBe(false);
  });
});

describe('ikStatusOf', () => {
  it('原型带 IK 链：按原型开关 / 自动 IK 开关给出三种文案', () => {
    expect(ikStatusOf({ chain: ['upper', 'fore'] }, true)).toBe('IK 链：upper → fore');
    expect(ikStatusOf({ chain: ['upper', 'fore'] }, false)).toBe('IK 链：upper → fore（自动 IK 已关）');
    expect(ikStatusOf({ chain: ['upper'], enabled: false }, true)).toBe('IK 链：upper（原型里已关）');
  });

  it('原型没声明 IK：按自动 IK 开关区分成链解算 / 单骨 FK', () => {
    expect(ikStatusOf(undefined, true)).toBe('自动成链：拖骨链末端整链解算');
    expect(ikStatusOf(undefined, false)).toBe('FK：拖骨只转单骨');
  });
});

describe('poseModeLabelOf', () => {
  it('自动落帧优先，其余按静态 / 当前帧 / 预览区分', () => {
    expect(poseModeLabelOf(true, false, true)).toBe('正在改这一帧（自动落帧）');
    expect(poseModeLabelOf(true, true, false)).toBe('自动落帧（改数值即写帧）');
    expect(poseModeLabelOf(false, true, false)).toBe('自由变换（无关键帧）');
    expect(poseModeLabelOf(false, false, true)).toBe('正在改这一帧');
    expect(poseModeLabelOf(false, false, false)).toBe('预览，未落帧');
  });
});

describe('cardColorHexOf', () => {
  it('合法 hex 原样返回，非法或没有卡片时回退默认色', () => {
    const card = { fill: '#AbCdEf', borderColor: '#112233' } as unknown as CoreCard;
    expect(cardColorHexOf(card)).toEqual({ fill: '#AbCdEf', border: '#112233' });
    const bad = { fill: 'red', borderColor: 'nope' } as unknown as CoreCard;
    expect(cardColorHexOf(bad)).toEqual({ fill: '#24364c', border: '#5c84a9' });
    expect(cardColorHexOf(undefined)).toEqual({ fill: '#24364c', border: '#5c84a9' });
  });
});