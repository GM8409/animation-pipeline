// B8d4 · 骨架面板（从 `Inspector.tsx` 拆出）
//
// 绘画台的骨架坞对应 draw 的几组控件：静息角 / 骨名、骨长、加子骨 / 删骨、换父骨、
// 以及**部件绑定**。它们的共同前提是"已经选中了一根骨"。
//
// 绑定是**素材**的事实（proto.json）：从画素材到出素材不知道视频剪辑存在，剪辑侧只从工程拿素材。
// 2026-12-18 洗牌后旧剪辑 `pose:<骨>` 行为块已删，姿态关键帧由新的 ClipCore 运动通道承载，不在素材侧。
import { BoneIdentityBlock } from './BoneIdentityBlock.tsx';
import { BoneStructureBlock } from './BoneStructureBlock.tsx';
import { BatchParent } from './BatchParent.tsx';
import { manyOf, type BonePanelProps } from './bone-panel-model.ts';

export function BonePanel({
  bone,
  path,
  len,
  restAng,
  name,
  parent,
  onBone,
  onDeleteBone,
  parts,
  onBindPart,
  onUnbindBone,
  picked,
  nodes,
  addChildAction,
  deleteBoneAction,
  diag = null,
  weight,
  wtR = 0,
  onBoneLive,
  onBoneLiveEnd,
}: BonePanelProps) {
  const many = manyOf(picked);
  return (
    <div data-testid="bone-dock" data-bone={bone} data-many={many ? '1' : '0'}>
      <strong>{many ? `${picked?.length ?? 0} 根骨` : (name ?? bone)}</strong>
      {many ? (
        <BatchParent picked={picked ?? []} nodes={nodes ?? []} path={path} onBone={onBone} />
      ) : (
        <BoneIdentityBlock bone={bone} path={path} restAng={restAng} name={name} onBone={onBone} />
      )}
      {diag === null || many ? null : (
        <p data-testid="bone-diag" className="note">
          {diag}
        </p>
      )}
      {many ? null : (
        <BoneStructureBlock
          bone={bone}
          path={path}
          len={len}
          parent={parent}
          onBone={onBone}
          onDeleteBone={onDeleteBone}
          addChildAction={addChildAction}
          deleteBoneAction={deleteBoneAction}
          parts={parts}
          onBindPart={onBindPart}
          onUnbindBone={onUnbindBone}
          weight={weight}
          wtR={wtR}
          onBoneLive={onBoneLive}
          onBoneLiveEnd={onBoneLiveEnd}
        />
      )}
    </div>
  );
}