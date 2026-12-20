// 单根的结构块：骨长（＋子骨 / 删骨）、换父骨、部件绑定。都要拿得到原型（`path !== null`）。
//
// 部件绑定（draw 的 `shape.binds` / `#bindInfo` / `#unbindBtn`）：列出这份素材的部件与各自的骨，
// 点一下绑/解绑。写 proto.json，几何一格不动。剪辑侧看不到这一区——它只认 `pose:<骨>`。
//
// 2026-12-18 照 draw 的 `#skBoundSect` / `#skBoundPose`：
//   只把「当前这根骨绑定的实例」放在展开的「已绑定 · n」折叠区里（每项单行 + 行内解绑）；
//   其余部件收进默认收起的「其他实例」，不再把全部部件逐条摊成 2N 行。
import type { BoneEdit } from '../../../runtime/bones.ts';
import { DockSection } from '../../components/dock/DockSection.tsx';
import { PartBinds } from './PartBinds.tsx';
import type { PartRow } from './PartBinds.tsx';
import { BoneActions, BoneLenField } from './BoneLenField.tsx';
import { BoneParentField } from './BoneParentField.tsx';
import { RigWeightSection } from './RigWeightSection.tsx';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export interface BoneStructureBlockProps {
  readonly bone: string;
  readonly path: string | null;
  readonly len: number | null;
  readonly parent?: { readonly parent: string | null; readonly options: readonly string[] };
  readonly onBone?: (path: string, change: BoneEdit) => void;
  readonly onDeleteBone?: (path: string, bone: string) => void;
  readonly addChildAction?: { readonly enabled: boolean; readonly reason: string };
  readonly deleteBoneAction?: { readonly enabled: boolean; readonly reason: string };
  /** 这份素材的部件与各自的骨（`bone` 空 = 没绑）。绑定是素材事实，写在 proto.json。 */
  readonly parts?: readonly PartRow[];
  /** 绑 / 解绑：`bone` 为 null = 解绑；几何保持不动（draw 的 bind 不改变外观）。 */
  readonly onBindPart?: (path: string, part: string, bone: string | null) => void;
  /** 只断「这一件 × 这一根骨」的关系（同链多骨时不能把其它骨一起解掉）。 */
  readonly onUnbindBone?: (path: string, part: string, bone: string) => void;
  /** 骨架结构「权重」分区：会话句柄与当前骨半径。 */
  readonly weight?: PaintWeightHandle;
  readonly wtR?: number;
  readonly onBoneLive?: (path: string, change: BoneEdit, session: string) => void;
  readonly onBoneLiveEnd?: () => void;
}

function BoundPartsBlock({
  boundParts,
  otherParts,
  bone,
  path,
  onBindPart,
  onUnbindBone,
}: {
  readonly boundParts: readonly PartRow[];
  readonly otherParts: readonly PartRow[];
  readonly bone: string;
  readonly path: string | null;
  readonly onBindPart: (path: string, part: string, bone: string | null) => void;
  readonly onUnbindBone?: (path: string, part: string, bone: string) => void;
}) {
  return (
    <div data-testid="part-binds">
      <DockSection title="已绑定" count={boundParts.length} defaultOpen testId="rig-bound-sect">
        {boundParts.length === 0 ? (
          <p className="note">这根骨还没有绑定实例；展开下面「其他实例」可追加绑定。</p>
        ) : (
          <PartBinds
            testId="rig-bound-list"
            parts={boundParts}
            bone={bone}
            path={path}
            onBindPart={onBindPart}
            onUnbindBone={onUnbindBone}
          />
        )}
      </DockSection>
      {otherParts.length === 0 ? null : (
        <DockSection title="其他实例" count={otherParts.length} defaultOpen={false} testId="rig-other-sect">
          <PartBinds
            testId="rig-other-list"
            parts={otherParts}
            bone={bone}
            path={path}
            onBindPart={onBindPart}
            onUnbindBone={onUnbindBone}
            showBones
          />
        </DockSection>
      )}
    </div>
  );
}

export function BoneStructureBlock({
  bone,
  path,
  len,
  parent,
  onBone,
  onDeleteBone,
  addChildAction,
  deleteBoneAction,
  parts,
  onBindPart,
  onUnbindBone,
  weight,
  wtR = 0,
  onBoneLive,
  onBoneLiveEnd,
}: BoneStructureBlockProps) {
  const isBound = (part: PartRow): boolean => part.bone === bone || part.binds?.includes(bone) === true;
  const boundParts = parts?.filter(isBound) ?? [];
  const otherParts = parts?.filter((part) => !isBound(part)) ?? [];
  return (
    <>
      {path !== null && len !== null && onBone !== undefined ? (
        <BoneLenField
          bone={bone}
          path={path}
          len={len}
          onBone={onBone}
        />
      ) : null}
      {path !== null && parent !== undefined && onBone !== undefined ? (
        <BoneParentField bone={bone} path={path} parent={parent} onBone={onBone} />
      ) : null}
      {path !== null && onBone !== undefined ? (
        <BoneActions
          bone={bone}
          path={path}
          onBone={onBone}
          onDeleteBone={onDeleteBone}
          addChildAction={addChildAction}
          deleteBoneAction={deleteBoneAction}
        />
      ) : null}
      {path !== null && weight !== undefined && onBone !== undefined ? (
        <RigWeightSection
          weight={weight}
          bone={bone}
          path={path}
          wtR={wtR}
          hasBound={boundParts.length > 0}
          onBone={onBone}
          onBoneLive={onBoneLive}
          onBoneLiveEnd={onBoneLiveEnd}
        />
      ) : null}
      {parts === undefined || onBindPart === undefined ? null : (
        <BoundPartsBlock
          boundParts={boundParts}
          otherParts={otherParts}
          bone={bone}
          path={path}
          onBindPart={onBindPart}
          onUnbindBone={onUnbindBone}
        />
      )}
    </>
  );
}