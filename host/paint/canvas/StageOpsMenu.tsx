// 对象态右键面板（P2：从 `PaintStage.tsx` 切出）。只管"把菜单画出来、把点击转成回调"，
// 不持状态——`ops` 坐标归 `useStageOps` 管。
import { PaintOpsMenu } from '../docks/PaintOpsMenu.tsx';
import type { PaintStageProps } from './paint-stage-model.ts';

export function StageOpsMenu({
  stage,
  at,
  onClose,
}: {
  readonly stage: PaintStageProps;
  readonly at: { readonly x: number; readonly y: number };
  readonly onClose: () => void;
}) {
  const { parts = [], selBones = [], step = 1 } = stage;
  const reorder = stage.onReorder ?? (() => Promise.resolve(false));
  const duplicate = stage.onDuplicate ?? (() => Promise.resolve([]));
  const deleteSelected = stage.onDeleteSelected ?? (() => undefined);
  const pickParts = stage.onPickParts;
  const superPick = stage.onSuperPick ?? (() => undefined);
  const setStep = stage.onStep ?? (() => undefined);

  const proto = stage.found?.proto ?? null;
  const fig = proto !== null && proto.engine === 'fig' ? proto : null;
  const name = parts.length === 0 ? '' : (fig?.parts.find((item) => item.id === parts[0])?.name ?? String(parts[0]));
  const partCount = parts.length;
  const boneCount = selBones.length;

  return (
    <PaintOpsMenu
      x={at.x}
      y={at.y}
      partCount={partCount}
      boneCount={boneCount}
      step={step}
      targetName={name}
      onStep={setStep}
      mirrorReason={boneCount > 0 ? '骨镜像暂不支持：先只选实例再镜像' : ''}
      onClose={onClose}
      onSuperPick={() => {
        onClose();
        superPick(true);
      }}
      onTop={() => {
        void reorder(parts, 'top').then((ok) => {
          if (ok) onClose();
        });
      }}
      onBottom={() => {
        void reorder(parts, 'bottom').then((ok) => {
          if (ok) onClose();
        });
      }}
      onDuplicate={() => {
        void duplicate(parts, false).then((ids) => {
          if (ids.length > 0) pickParts?.(ids, false);
          onClose();
        });
      }}
      onMirror={() => {
        if (boneCount > 0) return;
        void duplicate(parts, true).then((ids) => {
          if (ids.length > 0) pickParts?.(ids, false);
          onClose();
        });
      }}
      onDelete={() => {
        deleteSelected();
        onClose();
      }}
    />
  );
}
