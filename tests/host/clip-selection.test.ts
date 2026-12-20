// 剪辑区选中/右栏面板路由纯判断：锁住面板条件顺序与 Delete 删除优先级。
import { describe, expect, it } from 'vitest';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import { deleteTargetOf, rightPanelOf } from '../../host/clip/clip-selection.ts';

const clip = { instances: [] } as unknown as ClipCore;

describe('rightPanelOf', () => {
  it('右栏关闭：一律 closed', () => {
    for (const hasClip of [true, false]) {
      for (const cameraSelected of [true, false]) {
        for (const hasSelected of [true, false]) {
          expect(rightPanelOf({ rightOpen: false, hasClip, cameraSelected, hasSelected })).toBe('closed');
        }
      }
    }
  });

  it('无片段：即使选了镜头也显示 ClipPanel（旧条件顺序）', () => {
    expect(rightPanelOf({ rightOpen: true, hasClip: false, cameraSelected: false, hasSelected: false })).toBe('panel');
    expect(rightPanelOf({ rightOpen: true, hasClip: false, cameraSelected: true, hasSelected: true })).toBe('panel');
  });

  it('有片段：未选镜头且无实例选中 → ClipPanel', () => {
    expect(rightPanelOf({ rightOpen: true, hasClip: true, cameraSelected: false, hasSelected: false })).toBe('panel');
  });

  it('有片段：选了镜头 → CameraInspector（优先于实例）', () => {
    expect(rightPanelOf({ rightOpen: true, hasClip: true, cameraSelected: true, hasSelected: false })).toBe('camera');
    expect(rightPanelOf({ rightOpen: true, hasClip: true, cameraSelected: true, hasSelected: true })).toBe('camera');
  });

  it('有片段：选中实例且未选镜头 → ClipInspector', () => {
    expect(rightPanelOf({ rightOpen: true, hasClip: true, cameraSelected: false, hasSelected: true })).toBe('inspector');
  });
});

describe('deleteTargetOf', () => {
  const base = {
    clip,
    selectedBeatAt: null,
    cameraSelected: false,
    selectedCameraKey: null,
    selectedId: null,
    selectedKey: null,
    instanceExists: false,
  };

  it('拍点优先级最高（即使没片段 / 同时选了别的）', () => {
    expect(deleteTargetOf({ ...base, clip: null, selectedBeatAt: 1.5 })).toBe('beat');
    expect(
      deleteTargetOf({ ...base, selectedBeatAt: 1.5, cameraSelected: true, selectedCameraKey: 0.5, selectedId: 'arm' }),
    ).toBe('beat');
  });

  it('无片段 → none；有片段但没选任何东西 → none', () => {
    expect(deleteTargetOf({ ...base, clip: null })).toBe('none');
    expect(deleteTargetOf(base)).toBe('none');
  });

  it('镜头选中且有关键帧 → camera-key（优先于实例）', () => {
    expect(
      deleteTargetOf({ ...base, cameraSelected: true, selectedCameraKey: 0.5, selectedId: 'arm', instanceExists: true }),
    ).toBe('camera-key');
  });

  it('镜头选中但关键帧为空：仍按旧逻辑落到实例 / 无目标', () => {
    expect(deleteTargetOf({ ...base, cameraSelected: true, selectedCameraKey: null })).toBe('none');
    expect(
      deleteTargetOf({ ...base, cameraSelected: true, selectedCameraKey: null, selectedId: 'arm', instanceExists: true }),
    ).toBe('instance');
  });

  it('实例不存在 → none（即使选了关键帧）', () => {
    expect(deleteTargetOf({ ...base, selectedId: 'arm', selectedKey: 0, instanceExists: false })).toBe('none');
  });

  it('实例存在：选了关键帧 → pose-key；否则删实例', () => {
    expect(deleteTargetOf({ ...base, selectedId: 'arm', selectedKey: 0, instanceExists: true })).toBe('pose-key');
    expect(deleteTargetOf({ ...base, selectedId: 'arm', selectedKey: null, instanceExists: true })).toBe('instance');
  });
});