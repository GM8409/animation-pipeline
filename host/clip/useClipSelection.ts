// 剪辑区 Delete / Backspace 删除选中目标的执行胶水（目标优先级在 clip-selection.ts 的 deleteTargetOf）。
import { useCallback } from 'react';
import type { MutableRefObject } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import { coreKeyTimes } from '../../contract/core-motion.ts';
import { cameraKeyTimes } from '../../runtime/camera.ts';
import { removeCoreCameraKey, removeCorePoseKey } from '../app/core-edit.ts';
import type { CameraPending } from './clip-camera.ts';
import { messageOf, removeInstance } from './clip-ops.ts';
import type { PendingPose } from './clip-pose.ts';
import { deleteTargetOf } from './clip-selection.ts';
import type { ClipSession } from './useClip.ts';

interface DeleteUi {
  readonly setSelectedCameraKey: (key: number | null) => void;
  readonly setCameraPending: (pending: CameraPending | null) => void;
  readonly setSelectedKey: (key: number | null) => void;
  readonly setSelectedId: (id: string | null) => void;
  readonly setPending: (pending: PendingPose | null) => void;
  readonly setProblem: (message: string | null) => void;
}

export interface DeleteSelectionOptions {
  readonly clipRef: MutableRefObject<ClipCore | null>;
  readonly selectedBeatAt: number | null;
  readonly cameraSelected: boolean;
  readonly selectedCameraKey: number | null;
  readonly selectedId: string | null;
  readonly selectedKey: number | null;
  readonly session: ClipSession;
  readonly deleteBeatActionRef: MutableRefObject<(at: number) => void>;
  readonly ui: DeleteUi;
}

function deleteCameraKey(current: ClipCore, key: number, session: ClipSession, ui: DeleteUi): void {
  if (!cameraKeyTimes(current).some((item) => Math.abs(item - key) <= 1e-6)) {
    ui.setSelectedCameraKey(null);
    return;
  }
  try {
    const next = removeCoreCameraKey(current, key);
    session.commit(next, `删镜头帧 ${key.toFixed(2)}s`);
    ui.setSelectedCameraKey(null);
    ui.setCameraPending(null);
    ui.setProblem(null);
  } catch (error) {
    ui.setProblem(`删镜头帧失败：${messageOf(error)}`);
  }
}

function deletePoseKey(
  current: ClipCore,
  instance: ClipCore['instances'][number],
  selectedId: string,
  key: number,
  session: ClipSession,
  ui: DeleteUi,
): void {
  if (!coreKeyTimes(instance).some((item) => Math.abs(item - key) <= 1e-6)) {
    ui.setSelectedKey(null);
    return;
  }
  try {
    const next = removeCorePoseKey(current, selectedId, key);
    session.commit(next, `删关键帧 ${key}s`);
    ui.setSelectedKey(null);
    ui.setPending(null);
    ui.setProblem(null);
  } catch (error) {
    ui.setProblem(`删关键帧失败：${messageOf(error)}`);
  }
}

function deleteInstance(current: ClipCore, selectedId: string, session: ClipSession, ui: DeleteUi): void {
  session.commit(removeInstance(current, selectedId), `删实例 ${selectedId}`);
  ui.setSelectedId(null);
  ui.setSelectedKey(null);
  ui.setPending(null);
  ui.setProblem(null);
}

/** Delete / Backspace：拍点 > 镜头帧 > 姿态关键帧 > 实例；删帧后保留实例选择，再按一次才删实例。 */
export function useDeleteSelection(options: DeleteSelectionOptions): () => void {
  const { clipRef, selectedBeatAt, cameraSelected, selectedCameraKey, selectedId, selectedKey, session, deleteBeatActionRef } = options;
  const { setSelectedCameraKey, setCameraPending, setSelectedKey, setSelectedId, setPending, setProblem } = options.ui;
  const ui: DeleteUi = { setSelectedCameraKey, setCameraPending, setSelectedKey, setSelectedId, setPending, setProblem };
  return useCallback((): void => {
    const current = clipRef.current;
    const instance =
      current === null || selectedId === null ? undefined : current.instances.find((item) => item.id === selectedId);
    const target = deleteTargetOf({
      clip: current,
      selectedBeatAt,
      cameraSelected,
      selectedCameraKey,
      selectedId,
      selectedKey,
      instanceExists: instance !== undefined,
    });
    if (target === 'beat') {
      if (selectedBeatAt !== null) deleteBeatActionRef.current(selectedBeatAt);
      return;
    }
    if (current === null) return;
    if (target === 'camera-key' && selectedCameraKey !== null) {
      deleteCameraKey(current, selectedCameraKey, session, ui);
      return;
    }
    if (target === 'pose-key' && instance !== undefined && selectedId !== null && selectedKey !== null) {
      deletePoseKey(current, instance, selectedId, selectedKey, session, ui);
      return;
    }
    if (target === 'instance' && selectedId !== null) deleteInstance(current, selectedId, session, ui);
  }, [
    cameraSelected,
    clipRef,
    deleteBeatActionRef,
    selectedBeatAt,
    selectedCameraKey,
    selectedId,
    selectedKey,
    session,
    setCameraPending,
    setPending,
    setProblem,
    setSelectedCameraKey,
    setSelectedId,
    setSelectedKey,
  ]);
}