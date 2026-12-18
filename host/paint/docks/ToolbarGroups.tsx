// 工具条里的按钮组：逐个对照 draw `index.html` 的 `.tools`（五组 + 常显那组）。
//
// draw 的排布（2026-12-17 一比一抄过来）：
//   modeGroup     对象 / 编辑 / 骨架                                —— 恒显示
//   objectTools   选择 / 创建 / 绑定                                 —— 对象态
//   editTools     点 / 线 / 面 / 骨架 / 引力场 / 归点笔刷(选骨才显)   —— 编辑态
//   editSession   完成 / 取消                                        —— 编辑态，单独一组
//   skeletonTools 骨架树 / 姿态                                      —— 骨架态
//   （无 id）      手绘 / 撤销 / 重做 / 适配                          —— 恒显示
// 类名一律用 draw 的 `brush`（`app.css` 的 `.tools .brush`），选中态 `.on`。
import type { PaintEditSub } from '../canvas/paint-points.ts';
import type { PaintCreateTool } from '../ops/paint-create.ts';

export const ToolbarSep = () => null;

const cls = (on: boolean): string => (on ? 'brush on' : 'brush');

/** 引力场：圆点 + 虚线环（draw `#fieldBtn` 的图标）。 */
const ICON_FIELD = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="8" strokeDasharray="3 3" />
  </svg>
);

/** 归点笔刷：小刷子（draw `#weightBtn` 的图标）。 */
const ICON_WEIGHT = (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 20l4-9 5 5-9 4z" />
    <path d="M9 11l7-7 4 4-7 7" />
  </svg>
);

export function ModeButtons({ skeleton, edit, editAction, onSkeleton, onEdit }: {
  readonly skeleton: boolean;
  readonly edit: boolean;
  readonly editAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onSkeleton: (next: boolean) => void;
  readonly onEdit: (next: boolean) => void;
}) {
  return (
    <>
      <button type="button" className={cls(!skeleton && !edit)} data-testid="paint-object" title="对象模式（Tab）：选实例、拖盒、整体移动" onClick={() => onSkeleton(false)}>
        对象
      </button>
      <button
        type="button"
        className={cls(edit)}
        data-testid="paint-edit"
        disabled={!edit && editAction !== undefined && !editAction.enabled}
        title={edit ? '退出编辑（回对象，Tab 也行）' : (editAction?.reason || '编辑：改这一块的点 / 线 / 面')}
        onClick={() => onEdit(!edit)}
      >
        {edit ? '编辑中' : '编辑'}
      </button>
      <button type="button" className={cls(skeleton)} data-testid="paint-skeleton" title="骨架模式：姿态控制台，检查绑定效果" onClick={() => onSkeleton(true)}>
        骨架
      </button>
    </>
  );
}

/** 对象态：选择 / 创建 / 绑定（draw 的 `#objectTools`）。 */
export function ObjectTools({ createOn, bindPick, bindAction, part, brushOn = false, onSelect, onCreate, onBind }: {
  readonly createOn: boolean;
  readonly bindPick: boolean;
  readonly bindAction?: { readonly enabled: boolean; readonly reason: string };
  readonly part: string | null;
  readonly brushOn?: boolean;
  readonly onSelect: () => void;
  readonly onCreate: () => void;
  readonly onBind: () => void;
}) {
  return (
    <>
      <button type="button" className={cls(!createOn && !bindPick && !brushOn)} data-testid="paint-tool-select" title="选择 / 整体移动（退回选择，收起创建与绑定）" onClick={onSelect}>
        选择
      </button>
      <button type="button" className={cls(createOn)} data-testid="paint-tool-create" title="创建几何：线 / 矩形 / 圆形 / 多边形（类型在「创建几何」坞里选）" onClick={onCreate}>
        创建
      </button>
      <button
        type="button"
        className={cls(bindPick)}
        data-testid="paint-bind"
        disabled={bindAction?.enabled === false || (bindAction === undefined && part === null)}
        title={bindAction?.reason || (part === null ? '先选一个部件，再点绑定' : '绑定：把选中部件挂到画布上的骨')}
        onClick={onBind}
      >
        {bindPick ? '取消绑定' : '绑定'}
      </button>
    </>
  );
}

/** 编辑态：点 / 线 / 面 / 骨架 / 引力场 / 归点笔刷（draw 的 `#editTools`）。 */
export function EditTools({ editSub, subLocked, fieldOn, weight, onSub, onField, onWeight }: {
  readonly editSub: PaintEditSub;
  readonly subLocked: boolean;
  readonly fieldOn: boolean;
  /** 归点笔刷：draw 里这颗按钮 `hidden` 直到选中一根骨，这里用 disabled + title 说原因。 */
  readonly weight?: { readonly active: boolean; readonly canActivate: boolean; readonly reason: string; readonly toggle: () => void };
  readonly onSub: (next: PaintEditSub) => void;
  readonly onField: () => void;
  readonly onWeight: () => void;
}) {
  // 引力场在编辑态点 / 线 / 面都可用；骨架子态或手绘实例（subLocked）时置灰。
  const fieldAllowed = editSub !== 'bone' && !subLocked;
  const boneEdit = editSub === 'bone';
  const subDisabled = subLocked || boneEdit;
  const titleOf = (sub: 'point' | 'edge' | 'face'): string => boneEdit
    ? '正在编辑骨架结构：先回对象态选中几何实例，再进入点 / 线 / 面编辑'
    : subLocked
      ? '手绘实例：没有点 / 线 / 面（续画用画笔）'
      : sub === 'point'
        ? '点选择（1）：只有这里能拖点'
        : sub === 'edge' ? '线选择（2）' : '面选择（3）';
  return (
    <>
      {(['point', 'edge', 'face'] as const).map((sub) => (
        <button
          key={sub}
          type="button"
          className={cls(editSub === sub)}
          data-testid={`paint-sub-${sub}`}
          disabled={subDisabled}
          title={titleOf(sub)}
          onClick={() => onSub(sub)}
        >
          {sub === 'point' ? '点' : sub === 'edge' ? '线' : '面'}
        </button>
      ))}
      <button type="button" className={cls(editSub === 'bone')} data-testid="paint-sub-bone" title="骨架结构：增删骨 / 影响范围 / 绑定" onClick={() => onSub('bone')}>
        骨架
      </button>
      <button
        type="button"
        className={cls(fieldAllowed && fieldOn)}
        data-testid="paint-field"
        disabled={!fieldAllowed}
        title={subLocked
          ? '手绘实例：没有点（续画用画笔）'
          : editSub === 'bone'
            ? '引力场在点 / 线 / 面状态下可用（骨架态不可用）'
            : '引力场：按住左键推点（关掉面板即退出）'}
        onClick={onField}
      >
        {ICON_FIELD}
        <span>引力场</span>
      </button>
      <button
        type="button"
        className={cls(weight?.active === true)}
        data-testid="paint-weight-brush"
        disabled={weight === undefined || (!weight.active && !weight.canActivate)}
        title={weight === undefined ? '归点笔刷：需要先选一根骨' : weight.reason || '归点笔刷：把刷到的点归给选中的骨'}
        onClick={onWeight}
      >
        {ICON_WEIGHT}
        <span>归点笔刷</span>
      </button>
    </>
  );
}

/** 编辑态单独一组：完成 / 取消（draw 的 `#editSession`）。 */
export function EditSession({ dirty, onDone, onCancel }: {
  readonly dirty: boolean;
  readonly onDone: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <>
      <button type="button" className="brush" data-testid="paint-done" disabled={!dirty} title={dirty ? '提交这一轮编辑' : '还没改过什么，不用提交'} onClick={onDone}>
        完成
      </button>
      <button type="button" className="brush" data-testid="paint-cancel" disabled={!dirty} title={dirty ? '回滚这一轮编辑' : '还没改过什么，没有可回滚的'} onClick={onCancel}>
        取消
      </button>
    </>
  );
}

/** 骨架态：骨架树 / 姿态（draw 的 `#skeletonTools`）。 */
export function SkeletonTools({ tab, onTab }: {
  readonly tab: 'tree' | 'pose';
  readonly onTab: (next: 'tree' | 'pose') => void;
}) {
  return (
    <>
      <button type="button" className={cls(tab === 'tree')} data-testid="paint-sk-tree" title="骨架树：浏览层级、点选骨" onClick={() => onTab('tree')}>
        骨架树
      </button>
      <button type="button" className={cls(tab === 'pose')} data-testid="paint-sk-pose" title="姿态：拖动骨关节做 FK 旋转，检查绑定" onClick={() => onTab('pose')}>
        姿态
      </button>
    </>
  );
}

/** 手绘（恒显示的一组里的第一颗，draw `#toolBrush`）：开关画布上的笔，落这一件或新建一件。 */
export function BrushButton({ on, target, onToggle }: {
  readonly on: boolean;
  /** 会落到的实例名；null = 画完新建一件。 */
  readonly target: string | null;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={cls(on)}
      data-testid="paint-brush-tool"
      title={on ? '结束手绘（笔迹已落盘）' : target === null ? '手绘：画完会新建一件' : `手绘：继续画会追加到「${target}」`}
      onClick={onToggle}
    >
      手绘
    </button>
  );
}

export type { PaintCreateTool };