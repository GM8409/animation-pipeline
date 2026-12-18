// 画布区：只有一份素材的静息态（从 `PaintChrome.tsx` 切出来，压 400 行硬线）。
//
// 三句话都拦在这一层：code 素材不画（没有部件与骨）；没有 fig 素材不放空画布的白；
// fig 素材才建 `PaintCanvas`（它的 `key` 是 kind——换素材 = 重建，不沿用上一份的视图）。
//
// P2 再拆：props 类型 → `paint-stage-model.ts`，画布本体 → `PaintStageCanvas`，
// 右键面板 → `StageOpsMenu`，面板位置与开关 → `useStageOps`。这里只剩"拦三种情况 + 摆位置"。
import { PaintStageCanvas } from './PaintStageCanvas.tsx';
import { StageOpsMenu } from './StageOpsMenu.tsx';
import { useStageOps } from './useStageOps.ts';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import type { PaintStageProps } from './paint-stage-model.ts';

export type { PaintStageProps };

export function PaintStage(props: PaintStageProps) {
  const { found, width, height, parts = [], superPick = false } = props;
  const objectMode = !props.skeleton && props.edit !== true;
  const setSuperPick = props.onSuperPick ?? (() => undefined);
  const ops = useStageOps({ objectMode, width, height, bindPick: props.bindPick === true, superPick, onSuperPick: setSuperPick });

  if (found === null) {
    return (
      <main className="stage" data-testid="paint-stage">
        <EmptyState
          icon="image"
          title="还没有 fig 素材"
          text="新建一份空白原型（0 骨 0 部件），再在对象态往里加部件。"
          action={
            <div className="btns">
              <button type="button" data-testid="paint-stage-new" onClick={props.onNewProto}>
                新建素材
              </button>
            </div>
          }
        />
      </main>
    );
  }
  if (found.proto.engine !== 'fig') {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="note">「{found.proto.kind}」是 code 素材：这一页只画 fig 素材。</p>
      </main>
    );
  }
  const blank = found.proto.parts.length === 0;
  return (
    <main
      className="stage"
      data-testid="paint-stage"
      data-blank={blank ? '1' : undefined}
      style={{ position: 'relative' }}
      onContextMenu={(event) => {
        // 绑定拾取：右键收工取消（不在 pointerdown 里做，否则状态先变 false 会误开菜单）。
        if (props.bindPick === true) {
          event.preventDefault();
          props.onBindCancel?.();
          return;
        }
        if (!objectMode) return;
        ops.open(event);
      }}
    >
      {blank ? (
        <p style={{ position: 'absolute', left: 12, top: 12, pointerEvents: 'none' }}>
          「{found.proto.kind}」是空白素材：对象态在右坞「创建几何」里选矩形，在画布上拖一个框；骨在骨架姿态「进入骨架编辑」里加。
        </p>
      ) : null}
      <PaintStageCanvas {...props} />
      {ops.at !== null && objectMode && parts.length >= 0 ? (
        <StageOpsMenu stage={props} at={ops.at} onClose={ops.close} />
      ) : null}
    </main>
  );
}
