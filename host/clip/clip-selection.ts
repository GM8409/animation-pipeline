// 剪辑区选中目标与右栏面板路由的纯判断：不碰 React / DOM，顺序与旧 JSX 条件保持一致。
import type { ClipCore } from '../../contract/schema/clip-core.ts';

export type RightPanelKind = 'closed' | 'panel' | 'camera' | 'inspector';

export interface RightPanelInput {
  readonly rightOpen: boolean;
  readonly hasClip: boolean;
  readonly cameraSelected: boolean;
  readonly hasSelected: boolean;
}

/**
 * 右栏显示哪一个面板（条件顺序与旧 JSX 完全一致）：
 * 关闭 → 无面板；无片段 / 未选实例且未选镜头 → ClipPanel；选了镜头 → CameraInspector；否则 ClipInspector。
 */
export function rightPanelOf(input: RightPanelInput): RightPanelKind {
  const { rightOpen, hasClip, cameraSelected, hasSelected } = input;
  if (!rightOpen) return 'closed';
  if (!hasClip || (!cameraSelected && !hasSelected)) return 'panel';
  if (cameraSelected) return 'camera';
  return 'inspector';
}

export type DeleteTarget = 'beat' | 'camera-key' | 'pose-key' | 'instance' | 'none';

export interface DeleteTargetInput {
  readonly clip: ClipCore | null;
  readonly selectedBeatAt: number | null;
  readonly cameraSelected: boolean;
  readonly selectedCameraKey: number | null;
  readonly selectedId: string | null;
  readonly selectedKey: number | null;
  readonly instanceExists: boolean;
}

/**
 * Delete / Backspace 的唯一删除目标（优先级与旧 deleteSelection 完全一致）：
 * 拍点 > 镜头帧 > 姿态关键帧 > 实例；无片段 / 实例不存在时返回 none。
 */
export function deleteTargetOf(input: DeleteTargetInput): DeleteTarget {
  const { clip, selectedBeatAt, cameraSelected, selectedCameraKey, selectedId, selectedKey, instanceExists } = input;
  if (selectedBeatAt !== null) return 'beat';
  if (clip === null) return 'none';
  if (cameraSelected && selectedCameraKey !== null) return 'camera-key';
  if (selectedId === null) return 'none';
  if (!instanceExists) return 'none';
  if (selectedKey !== null) return 'pose-key';
  return 'instance';
}