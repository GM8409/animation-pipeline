// 工具条里的三组按钮：模式组（对象 / 编辑 / 骨架）/ 编辑子态（点 · 线 · 面 · 骨架 + 完成取消）/ 绑定。
// P2 从 `PaintToolbar` 切出；分隔条也在这里，免得调用处重复写一段内联 style。
import type { PaintEditSub } from '../canvas/paint-points.ts';

const SEP = { width: 1, height: 18, background: '#2c2c36', margin: '0 4px' } as const;

export const ToolbarSep = () => <span style={SEP} />;

export function ModeButtons({ skeleton, edit, editAction, onSkeleton, onEdit }: {
  readonly skeleton: boolean;
  readonly edit: boolean;
  readonly editAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onSkeleton: (next: boolean) => void;
  readonly onEdit: (next: boolean) => void;
}) {
  return (
    <>
      <button type="button" data-testid="paint-object" data-on={!skeleton && !edit ? '1' : '0'} onClick={() => onSkeleton(false)}>
        对象
      </button>
      <button
        type="button"
        data-testid="paint-edit"
        data-on={edit ? '1' : '0'}
        disabled={!edit && editAction !== undefined && !editAction.enabled}
        title={edit ? '退出编辑（回对象，Tab 也行）' : (editAction?.reason || '编辑：改这一块的点 / 线 / 面')}
        onClick={() => onEdit(!edit)}
      >
        {edit ? '编辑中' : '编辑'}
      </button>
      <button type="button" data-testid="paint-skeleton" data-on={skeleton ? '1' : '0'} onClick={() => onSkeleton(true)}>
        骨架
      </button>
    </>
  );
}

/** 编辑态才有的一组：点 / 线 / 面 / 骨架结构 + 完成 · 取消。 */
export function EditSubButtons({ editSub, subLocked, dirty, onSub, onDone, onCancel }: {
  readonly editSub: PaintEditSub;
  readonly subLocked: boolean;
  readonly dirty: boolean;
  readonly onSub: (next: PaintEditSub) => void;
  readonly onDone: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <>
      {(['point', 'edge', 'face'] as const).map((sub) => (
        <button
          key={sub}
          type="button"
          data-testid={`paint-sub-${sub}`}
          data-on={editSub === sub ? '1' : '0'}
          disabled={subLocked}
          title={subLocked ? '手绘实例：没有点 / 线 / 面（续画用画笔）' : sub === 'point' ? '点选择（1）：只有这里能拖点' : sub === 'edge' ? '线选择（2）' : '面选择（3）'}
          onClick={() => onSub(sub)}
        >
          {sub === 'point' ? '点' : sub === 'edge' ? '线' : '面'}
        </button>
      ))}
      <button type="button" data-testid="paint-sub-bone" data-on={editSub === 'bone' ? '1' : '0'} title="骨架结构：增删骨 / 换父" onClick={() => onSub('bone')}>
        骨架
      </button>
      <ToolbarSep />
      <button type="button" data-testid="paint-done" disabled={!dirty} title="提交这一轮编辑" onClick={onDone}>
        完成
      </button>
      <button type="button" data-testid="paint-cancel" disabled={!dirty} title="回滚这一轮编辑" onClick={onCancel}>
        取消
      </button>
    </>
  );
}

/** 对象态的「绑定」：点一下进拾取，再点画布上的骨。 */
export function BindButton({ part, bindPick, bindAction, onBind }: {
  readonly part: string | null;
  readonly bindPick: boolean;
  readonly bindAction?: { readonly enabled: boolean; readonly reason: string };
  readonly onBind: () => void;
}) {
  return (
    <button
      type="button"
      data-testid="paint-bind"
      data-on={bindPick ? '1' : '0'}
      disabled={bindAction?.enabled === false || (bindAction === undefined && part === null)}
      title={bindAction?.reason || (part === null ? '先选一个部件，再点绑定' : '绑定：把选中部件挂到画布上的骨')}
      onClick={onBind}
    >
      {bindPick ? '取消绑定' : '绑定'}
    </button>
  );
}
