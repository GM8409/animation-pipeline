// ClipStage 手势松手/取消纯决策：回滚、提交文案与自动落帧复选选择。
import { describe, expect, it } from 'vitest';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import {
  boneEndDecisionOf,
  cameraEndDecisionOf,
  cardResizeEndDecisionOf,
  poseEndDecisionOf,
} from '../../host/clip/clip-stage-end.ts';

const baseClip = { id: 'clip', duration: 5, exit: { kind: 'cut' }, instances: [] } as unknown as ClipCore;
const lastClip = { ...baseClip, id: 'last' } as unknown as ClipCore;
const priorPending = { instanceId: 'arm', localT: 0, base: { x: 0, y: 0, rot: 0, scale: 1 }, bones: { upper: 10 } };
const priorCamera = { t: 0, cx: 10, cy: 20, zoom: 1 };

const poseBase = {
  mode: 'move' as const,
  instanceId: 'arm',
  localT: 1.25,
  hasKey: false,
  autoKey: false,
  staticPlacement: false,
  baseClip,
  last: null as ClipCore | null,
};

describe('poseEndDecisionOf', () => {
  it('取消时只回滚已提交预览；没有 last 不回滚 pending（旧行为）', () => {
    expect(poseEndDecisionOf({ ...poseBase, last: lastClip }, true)).toEqual({ revertClip: baseClip });
    expect(poseEndDecisionOf(poseBase, true)).toEqual({});
  });

  it('静态 placement：提交（改基础姿态），不选中关键帧', () => {
    expect(poseEndDecisionOf({ ...poseBase, staticPlacement: true, last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '移动 arm（改基础姿态）' },
    });
    expect(poseEndDecisionOf({ ...poseBase, staticPlacement: true }, false)).toEqual({});
  });

  it('已有键帧 / 自动落帧：提交并选中该关键帧；文案区分自动落帧；未移动（last null）不提交', () => {
    expect(poseEndDecisionOf({ ...poseBase, hasKey: true, last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '在 1.25s 移动 arm' },
      selectKeyT: 1.25,
    });
    expect(poseEndDecisionOf({ ...poseBase, autoKey: true, mode: 'rotate', last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '在 1.25s 旋转 arm（自动落帧）' },
      selectKeyT: 1.25,
    });
    expect(poseEndDecisionOf({ ...poseBase, hasKey: true }, false)).toEqual({});
  });
});

const boneBase = {
  moved: true,
  mode: 'fk' as const,
  chain: [] as readonly string[],
  instanceId: 'arm',
  boneId: 'upper',
  localT: 2,
  hasKey: false,
  autoKey: false,
  staticPose: false,
  baseClip,
  priorPending,
  touchedPending: false,
  last: null as ClipCore | null,
};

describe('boneEndDecisionOf', () => {
  it('取消：有 last 只回滚预览（即使同时 touchedPending 也不回滚 pending）；否则回滚 pending', () => {
    expect(
      boneEndDecisionOf({ ...boneBase, last: lastClip, touchedPending: true }, true),
    ).toEqual({ revertClip: baseClip });
    expect(boneEndDecisionOf({ ...boneBase, touchedPending: true }, true)).toEqual({
      revertScenePending: priorPending,
    });
    expect(boneEndDecisionOf({ ...boneBase, moved: false, touchedPending: true }, true)).toEqual({
      revertScenePending: priorPending,
    });
    expect(boneEndDecisionOf(boneBase, true)).toEqual({});
  });

  it('未移动：动过 pending 才回滚 pending', () => {
    expect(boneEndDecisionOf({ ...boneBase, moved: false, touchedPending: true }, false)).toEqual({
      revertScenePending: priorPending,
    });
    expect(boneEndDecisionOf({ ...boneBase, moved: false }, false)).toEqual({});
  });

  it('静态 FK / IK 提交文案（IK 静态沿用带 instanceId 的旧文案）', () => {
    expect(boneEndDecisionOf({ ...boneBase, staticPose: true, last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '转骨 arm upper' },
    });
    expect(
      boneEndDecisionOf(
        { ...boneBase, staticPose: true, mode: 'ik', chain: ['root', 'upper', 'fore'], last: lastClip },
        false,
      ),
    ).toEqual({ commit: { clip: lastClip, note: 'IK arm root → upper → fore' } });
  });

  it('键帧 / 自动落帧提交并选中帧；IK 动态文案不带 instanceId', () => {
    expect(
      boneEndDecisionOf({ ...boneBase, mode: 'ik', chain: ['upper', 'fore'], hasKey: true, last: lastClip }, false),
    ).toEqual({
      commit: { clip: lastClip, note: '在 2s IK upper → fore' },
      selectKeyT: 2,
    });
    expect(boneEndDecisionOf({ ...boneBase, autoKey: true, last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '在 2s 转骨 arm upper（自动落帧）' },
      selectKeyT: 2,
    });
    expect(boneEndDecisionOf({ ...boneBase, autoKey: true }, false)).toEqual({});
  });
});

describe('cardResizeEndDecisionOf', () => {
  const withCard = {
    ...baseClip,
    instances: [{ id: 'card', card: { width: 120.4, height: 60.6 } }],
  } as unknown as ClipCore;

  it('取消回滚；未移动不提交', () => {
    expect(
      cardResizeEndDecisionOf({ moved: true, instanceId: 'card', baseClip, last: lastClip }, true),
    ).toEqual({ revertClip: baseClip });
    expect(cardResizeEndDecisionOf({ moved: false, instanceId: 'card', baseClip, last: withCard }, false)).toEqual({});
  });

  it('移动后提交四舍五入宽高文案；卡片缺失时只有基础文案', () => {
    expect(cardResizeEndDecisionOf({ moved: true, instanceId: 'card', baseClip, last: withCard }, false)).toEqual({
      commit: { clip: withCard, note: '拉伸卡片 card → 120×61' },
    });
    expect(cardResizeEndDecisionOf({ moved: true, instanceId: 'card', baseClip, last: baseClip }, false)).toEqual({
      commit: { clip: baseClip, note: '拉伸卡片 card' },
    });
    expect(cardResizeEndDecisionOf({ moved: true, instanceId: 'card', baseClip, last: null }, false)).toEqual({});
  });
});

const cameraBase = {
  moved: true,
  t: 1.5,
  hasKeys: false,
  hasKeyAtT: false,
  autoKey: false,
  baseClip,
  priorPending: priorCamera,
  touchedPending: false,
  last: null as ClipCore | null,
};

describe('cameraEndDecisionOf', () => {
  it('取消时独立回滚预览与 pending（旧逻辑两者都会执行）', () => {
    expect(
      cameraEndDecisionOf({ ...cameraBase, last: lastClip, touchedPending: true }, true),
    ).toEqual({ revertClip: baseClip, revertCameraPending: priorCamera });
    expect(cameraEndDecisionOf({ ...cameraBase, moved: false, touchedPending: true }, false)).toEqual({
      revertCameraPending: priorCamera,
    });
    expect(cameraEndDecisionOf(cameraBase, false)).toEqual({});
  });

  it('无键帧无自动落帧：静态机位提交', () => {
    expect(cameraEndDecisionOf({ ...cameraBase, last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '移动镜头（静态机位）' },
    });
    expect(cameraEndDecisionOf(cameraBase, false)).toEqual({});
  });

  it('当前帧 / 自动落帧：提交并选中镜头帧；时刻两位小数', () => {
    expect(cameraEndDecisionOf({ ...cameraBase, hasKeys: true, hasKeyAtT: true, last: lastClip }, false)).toEqual({
      commit: { clip: lastClip, note: '在 1.50s 移动镜头' },
      selectCameraKeyT: 1.5,
    });
    expect(
      cameraEndDecisionOf({ ...cameraBase, autoKey: true, last: lastClip }, false),
    ).toEqual({
      commit: { clip: lastClip, note: '在 1.50s 移动镜头（自动落帧）' },
      selectCameraKeyT: 1.5,
    });
    expect(cameraEndDecisionOf({ ...cameraBase, hasKeys: true, autoKey: false, last: lastClip }, false)).toEqual({});
  });
});