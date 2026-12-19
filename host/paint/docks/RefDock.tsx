// 参考图坞：选图 → 画布虚线框 ⇒ 参考图层（默认加锁）。显隐 / 锁定 / 不透明度 / 改名 / 删除 / 层序都复用图层能力。
//
// 旧工程级 `project.ref` 仅保留只读兼容：还留在旧工程里时显示它的文件名，可单独移除。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintRefHandle } from '../hooks/usePaintRef.ts';

export function RefDock({ refs }: { readonly refs: PaintRefHandle }) {
  const pending = refs.pending;
  const name = pending !== null ? pending.name : (refs.sourceLabel || '未选择');
  const legacyOnly = refs.legacy !== null && refs.layers.length === 0;
  return (
    <DockFrame id="ref" title="参考图">
      <div className="row">
        <span>图片</span>
        <span className="note" data-testid="paint-ref-name" style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {name}
        </span>
      </div>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        data-testid="paint-ref-file"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file !== undefined) refs.pick(file);
          event.currentTarget.value = '';
        }}
      />
      <div className="btns">
        <button
          type="button"
          data-testid="paint-ref-pick"
          title={pending !== null ? '先把当前待放参考图拖进画布，或取消框定' : '选一张参考图（png / jpg / webp / gif）；选完在画布拖虚线框划定范围'}
          disabled={pending !== null}
          onClick={(event) => {
            const input = event.currentTarget.parentElement?.parentElement?.querySelector<HTMLInputElement>('[data-testid="paint-ref-file"]');
            input?.click();
          }}
        >
          添加参考图…
        </button>
        {pending !== null ? (
          <button type="button" data-testid="paint-ref-cancel" title="取消放置并清理未被引用的上传图片（Esc）" onClick={refs.cancelPlace}>
            取消框定
          </button>
        ) : (
          <button
            type="button"
            data-testid="paint-ref-clear"
            title={legacyOnly ? '移除旧工程级参考图' : '参考图层请在左侧图层里删除；这里只清理旧工程级 project.ref'}
            disabled={refs.legacy === null}
            onClick={refs.clearLegacy}
          >
            移除旧图
          </button>
        )}
      </div>
      {pending !== null ? (
        <p className="note" data-testid="paint-ref-pending">
          在画布上拖出虚线框划定范围（Esc 取消）。
        </p>
      ) : null}
      <p className="note" data-testid="paint-ref-note">
        {refs.note}
      </p>
      <p className="note">
        每个素材各一份参考图层；显隐 / 锁定 / 不透明度 / 改名 / 删除 / 层序走左侧图层面板。默认锁定不挡点击，解锁后可拖框或拖角；只作底图，不进部件与剪辑区。
      </p>
    </DockFrame>
  );
}