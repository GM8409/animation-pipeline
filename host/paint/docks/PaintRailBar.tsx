// B8e · 绘画区的壳零件：工具条 / 状态行（旧左竖条与旧工程弹层壳随 UI 统一移除）。
//
// 从 `PaintShell.tsx` 拆出来的理由与剪辑页一样（`check-size` 的函数 80 行硬线）：
// 取数留在壳里，落结果按块拆开。工具条只吃 props，不读 store。
// P2：工具条入参 → `paint-toolbar-model.ts`；三组按钮 → `ToolbarGroups.tsx`。
export type PaintView = 'assets' | 'layers';

import { BrushButton, EditSession, EditTools, ModeButtons, ObjectTools, SkeletonTools, ToolbarSep } from './ToolbarGroups.tsx';
import type { PaintToolbarProps } from './paint-toolbar-model.ts';

export { PaintStage } from '../canvas/PaintStage.tsx';

/** 工具条：按 draw 的 `.tools` 五组顺序摆（对象态 / 编辑态 / 编辑会话 / 骨架态 / 恒显示），
 *  最后一组是「面板」下拉。状态句在底部 `.hint`，不占这里。 */
export function PaintToolbar(props: PaintToolbarProps) {
  const { skeleton, edit, current, part, editSub, dirty, undoBusy, bindPick = false } = props;
  const canUndo = props.canUndo ?? true;
  const canRedo = props.canRedo ?? false;
  return (
    <div className="tools" data-testid="paint-toolbar">
      {/* 1) 模式组：对象 / 编辑 / 骨架 */}
      <div className="tgroup">
        <ModeButtons skeleton={skeleton} edit={edit} editAction={props.editAction} onSkeleton={props.onSkeleton} onEdit={props.onEdit} />
      </div>
      {/* 2) 对象态：选择 / 创建 / 绑定（draw 的 #objectTools） */}
      {!skeleton && !edit ? (
        <div className="tgroup">
          <ObjectTools
            createOn={props.createOn ?? (props.createTool !== null && props.createTool !== undefined)}
            bindPick={bindPick}
            bindAction={props.bindAction}
            part={part}
            brushOn={props.brushOn === true}
            onSelect={props.onSelect ?? (() => undefined)}
            onCreate={props.onCreate ?? (() => undefined)}
            onBind={props.onBind ?? (() => undefined)}
          />
        </div>
      ) : null}
      {/* 3) 编辑态：点 / 线 / 面 / 骨架 / 引力场 / 归点笔刷（draw 的 #editTools） */}
      {edit ? (
        <div className="tgroup">
          <EditTools
            editSub={editSub}
            subLocked={props.subLocked ?? false}
            fieldOn={props.fieldOn ?? false}
            weight={props.weight}
            onSub={props.onSub}
            onField={props.onField ?? (() => undefined)}
            onWeight={() => props.weight?.toggle()}
          />
        </div>
      ) : null}
      {/* 4) 编辑会话：完成 / 取消（draw 单独一组，不能和工具混在一起） */}
      {edit ? (
        <div className="tgroup">
          <EditSession dirty={dirty} onDone={props.onDone} onCancel={props.onCancel} />
        </div>
      ) : null}
      {/* 5) 骨架态：骨架树 / 姿态（draw 的 #skeletonTools） */}
      {skeleton ? (
        <div className="tgroup">
          <SkeletonTools tab={props.skeletonTab ?? 'pose'} onTab={props.onSkeletonTab ?? (() => undefined)} />
        </div>
      ) : null}
      {/* 6) 恒显示：手绘 / 撤销 / 重做 / 适配（draw 里就是这一组） */}
      <div className="tgroup">
        <BrushButton on={props.brushOn === true} target={props.brushTarget ?? null} onToggle={props.onBrush ?? (() => undefined)} />
        <button type="button" className="brush" data-testid="paint-undo" disabled={undoBusy || !canUndo} title={edit ? '撤销一步（只退当前编辑会话，不出编辑）' : canUndo ? '撤销上一步（Ctrl+Z）' : '没有可撤销的步骤（Ctrl+Z）'} onClick={props.onUndo}>
          撤销
        </button>
        <button type="button" className="brush" data-testid="paint-redo" disabled={!canRedo} title={canRedo ? '重做一步（Ctrl+Shift+Z / Ctrl+Y）' : '没有可重做的步骤'} onClick={props.onRedo ?? (() => undefined)}>
          重做
        </button>
        <button type="button" className="brush" data-testid="paint-fit" title="适配素材（双击画布同一条）" onClick={props.onFit}>
          适配
        </button>
      </div>
      {props.dockMenu === undefined ? null : (
        <div className="tgroup">{props.dockMenu}</div>
      )}
      {/* 面包屑与「已选」不再占工具条：draw 的画布工具只放动作，状态在底部 hint 里 */}
      <span hidden data-testid="paint-select" />
      <span hidden data-testid="paint-breadcrumb">{current === null ? '没有素材' : part === null ? current : `${current} · ${part}`}</span>
      <span hidden data-testid="paint-selected">已选 {props.selected} 项</span>
    </div>
  );
}

/** 画布左下角的提示行（draw 的 `.hint` 同位）：一段操作提示 + 一句刚落下的结果。 */
export function PaintStatusBar({ hint, status }: { readonly hint: string; readonly status: string }) {
  return (
    <div className="hint" data-testid="paint-status">
      <b>{hint}</b>
      <span> · {status}</span>
    </div>
  );
}