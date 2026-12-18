// B8d4 · 骨架面板（从 `Inspector.tsx` 拆出：块内聚、Inspector 已顶到 400 行硬线）
//
// draw 的骨架坞（010 / 011）在这边对应五组控件：姿态 `deg`、骨长、加子骨 / 删骨、换父骨、
// 以及**部件绑定**。它们的共同前提是"已经选中了一根骨"。
//
// 绑定为什么在这里（2026-12-12，第三次改口，这次按职责线定死）：绑定是**素材**的事实
// （draw 的 `shape.binds` 是 shape 自己的字段；我们的对应物是 `part.bone`），写的是
// proto.json。它曾经被放进实例属性面板（`appear.params.binds`），那是把 clip 当成了
// shape——剪辑侧于是不得不知道骨名，正是用户反复讲的"职责耦合"。
// 现在：画素材的人从画实例到出素材不知道视频剪辑存在；剪辑侧只从工程拿素材，
// 按素材给出的 `pose:<骨>` 接口编排，不再有任何绑定字段。
//
// 2026-12-14 拆块：入参与纯判定搬 `bone-panel-model.ts`；姿态块搬 `BonePoseBlock.tsx`；
// 静息角 / 骨名搬 `BoneIdentityBlock.tsx`；骨长 / 删骨 / 换父 / 部件绑定搬 `BoneStructureBlock.tsx`；
// 批量换父搬 `BatchParent.tsx`。本文件只剩"按单根 / 多选摆块"。
import { BonePoseBlock } from './BonePoseBlock.tsx';
import { BoneIdentityBlock } from './BoneIdentityBlock.tsx';
import { BoneStructureBlock } from './BoneStructureBlock.tsx';
import { BatchParent } from './BatchParent.tsx';
import { degOf, manyOf, poseBehaviorOf, type BonePanelProps } from './bone-panel-model.ts';

export function BonePanel({
  clip,
  bone,
  onEdit,
  status,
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
  onClearPose,
  addChildAction,
  deleteBoneAction,
  diag = null,
  weight,
  wtR = 0,
  onBoneLive,
  onBoneLiveEnd,
}: BonePanelProps) {
  const behavior = poseBehaviorOf(clip, bone);
  const deg = degOf(behavior);
  const many = manyOf(picked);
  return (
    <div data-testid="bone-dock" data-bone={bone} data-many={many ? '1' : '0'}>
      <strong>{many ? `${picked?.length ?? 0} 根骨` : (name ?? bone)}</strong>
      {many ? (
        <BatchParent picked={picked ?? []} nodes={nodes ?? []} path={path} onBone={onBone} />
      ) : (
        <BonePoseBlock clip={clip} bone={bone} behavior={behavior} deg={deg} onEdit={onEdit} />
      )}
      {diag === null || many ? null : (
        <p data-testid="bone-diag" className="note">
          {diag}
        </p>
      )}
      {onClearPose === undefined ? null : (
        <div className="btns">
          <button
            type="button"
            data-testid="pose-reset"
            title="删掉这一段的全部姿态块（pose:<骨>），骨架回静息"
            onClick={onClearPose}
          >
            复位姿态
          </button>
        </div>
      )}
      {many ? null : <BoneIdentityBlock bone={bone} path={path} restAng={restAng} name={name} onBone={onBone} />}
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
      {/* 绑定入口只在素材侧（2026-12-12）：clip 里已经没有 `binds` 这个字段，
          剪辑侧不该为了绑一根骨去读骨架结构。 */}
      {status === undefined ? null : (
        <p data-testid="props-status" className="note">
          {status}
        </p>
      )}
    </div>
  );
}
