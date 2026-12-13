// 骨架态与「编辑 · 骨架」的坞：页签、骨架树、姿态坞、结构坞（RigDock）、归点坞。P2 从 `PaintDocks` 切出。
//
// 四块由"哪个态 + 哪个子页"决定，彼此不叠加：
//   骨架态 · 树页 → 树；骨架态 · 姿态页 → 姿态坞；编辑态 · 骨 → 树 + 结构坞 + 归点坞。
import { partBindsOf } from '../../../runtime/bones.ts';
import { boneDiagOf } from '../../../runtime/interpreters/fig-bind.ts';
import { RigDock, SkeletonPoseDock, SkeletonTabs, SkeletonTreeDock } from './SkeletonDocks.tsx';
import { DEFAULT_WEIGHT_MARKS } from '../canvas/paint-weight-marks.ts';
import type { PaintDocksProps } from './paint-docks-model.ts';

export function SkeletonPanels(props: PaintDocksProps) {
  const { found, node, tree, bone, skeleton, policy, editSub, pose = {}, ik = null, ikOn = true } = props;
  if (found === null) return null;
  if (found.proto.engine !== 'fig') return null;
  const tab = props.skeletonTab ?? 'pose';
  const marks = props.weightMarks ?? DEFAULT_WEIGHT_MARKS;
  const onBind = props.onBindPart;
  const bind = onBind === undefined ? undefined : (path: string, id: string, next: string | null) => onBind(id, next);
  // 骨诊断：选中一根骨时算"挂了几块零件、共多少点"（draw 的 `#boneDiag`，只读）。
  const boneDiag = node === null ? null : boneDiagOf(found.proto, node.id).text;
  const partRows = partBindsOf(found.proto);
  return (
    <>
      {skeleton ? <SkeletonTabs tab={tab} onTab={props.onSkeletonTab ?? (() => undefined)} /> : null}
      {skeleton && tab === 'tree' ? <SkeletonTreeDock tree={tree} bone={bone} onPick={props.onPick} /> : null}
      {editSub === 'bone' ? <SkeletonTreeDock tree={tree} bone={bone} onPick={props.onPick} /> : null}
      {skeleton && tab === 'pose' ? (
        <SkeletonPoseDock
          tree={tree}
          node={node}
          pose={pose}
          ik={ik}
          ikOn={ikOn}
          showBuffer={marks.showBuffer}
          showPreOutline={marks.showPreOutline}
          onShowBuffer={marks.onShowBuffer}
          onShowPreOutline={marks.onShowPreOutline}
          onReset={props.onResetPose ?? (() => undefined)}
          onSetIk={props.onSetIk ?? (() => undefined)}
          onClearIk={props.onClearIk ?? (() => undefined)}
          onToggleIk={props.onToggleIk ?? (() => undefined)}
          onEnterBone={props.onEnterBone ?? (() => undefined)}
          bone={bone}
          path={found.path}
          parts={partRows}
          onBindPart={bind}
        />
      ) : null}
      {editSub === 'bone' ? (
        <RigDock
          path={found.path}
          tree={tree}
          node={node}
          onBone={props.onBone}
          onAddRoot={props.onAddRoot}
          addChildAction={policy.actions.addChild}
          deleteBoneAction={policy.actions.deleteBone}
          diag={boneDiag}
          parts={partRows}
          onBindPart={bind}
        />
      ) : null}
      {editSub === 'bone' ? props.weightDock : null}
    </>
  );
}
