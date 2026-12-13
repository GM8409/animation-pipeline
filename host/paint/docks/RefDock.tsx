// M3-09 参考图坞：draw `dock-ref`（选图 / 三线定标 / 移除 / 显示 / 透明度 45%）
//
// 为什么"定标"是按钮而不是"上传完自动进"：draw 上传后确实自动 `startCal()`，但重定标
// 只能靠这个按钮；两处共用同一个动作，按钮既有入口也当"重定标"用。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintRefHandle } from '../hooks/usePaintRef.ts';

export function RefDock({ refs }: { readonly refs: PaintRefHandle }) {
  return (
    <DockFrame id="ref" title="参考图">
      <label className="row" style={{ margin: '2px 0' }}>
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
        <span className="muted" data-testid="paint-ref-name" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {refs.name}
        </span>
        <button type="button" data-testid="paint-ref-pick" title="选一张参考图（png / jpg / webp / gif，≤12 MB）" onClick={(event) => {
          const input = event.currentTarget.parentElement?.querySelector<HTMLInputElement>('[data-testid="paint-ref-file"]');
          input?.click();
        }}>
          选择…
        </button>
      </label>
      <div className="row" style={{ margin: '2px 0' }}>
        <button type="button" data-testid="paint-ref-cal" title="三线定标：依次点头顶、脚底、身体中线" onClick={refs.startCal} disabled={!refs.ready}>
          三线定标
        </button>
        <button type="button" data-testid="paint-ref-clear" title="移除参考图（工程文件里也删掉）" onClick={refs.clear} disabled={refs.ref === null}>
          移除
        </button>
      </div>
      <label className="row" style={{ margin: '2px 0' }}>
        <span>显示</span>
        <input type="checkbox" data-testid="paint-ref-show" checked={refs.show} onChange={() => refs.setShow(!refs.show)} />
      </label>
      <label className="row" style={{ margin: '2px 0' }}>
        <span className="muted">透明度</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(refs.alpha * 100)}
          data-testid="paint-ref-alpha"
          onChange={(event) => refs.setAlpha(Number(event.currentTarget.value) / 100)}
        />
        <span className="muted" data-testid="paint-ref-alpha-value">{Math.round(refs.alpha * 100)}%</span>
      </label>
      <p className="muted" style={{ margin: '4px 0 0' }} data-testid="paint-ref-note">
        {refs.note}
      </p>
    </DockFrame>
  );
}
