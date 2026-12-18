// M3-09 参考图坞：draw `dock-ref`（选图 / 三线定标 / 移除 / 显示 / 透明度 45%）
//
// 为什么"定标"是按钮而不是"上传完自动进"：draw 上传后确实自动 `startCal()`，但重定标
// 只能靠这个按钮；两处共用同一个动作，按钮既有入口也当"重定标"用。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintRefHandle } from '../hooks/usePaintRef.ts';

export function RefDock({ refs }: { readonly refs: PaintRefHandle }) {
  return (
    <DockFrame id="ref" title="参考图">
      {/* draw 的结构：一行「文件名」+ 一行三颗按钮（选择 / 定标 / 移除）。
          以前把三颗按钮塞进 .row 里，标签列 52px 把名字挤成两行。 */}
      <div className="row">
        <span>图片</span>
        <span className="note" data-testid="paint-ref-name" style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {refs.name}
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
        <button type="button" data-testid="paint-ref-pick" title="选一张参考图（png / jpg / webp / gif，≤12 MB）" onClick={(event) => {
          const input = event.currentTarget.parentElement?.parentElement?.querySelector<HTMLInputElement>('[data-testid="paint-ref-file"]');
          input?.click();
        }}>
          选择…
        </button>
        <button type="button" data-testid="paint-ref-cal" title="三线定标：依次点头顶、脚底、身体中线（已定过就是重定）" onClick={refs.startCal} disabled={!refs.ready}>
          三线定标
        </button>
        <button type="button" data-testid="paint-ref-clear" title="移除参考图（工程文件里也删掉）" onClick={refs.clear} disabled={refs.ref === null}>
          移除
        </button>
      </div>
      <label className="row">
        <span>显示</span>
        <input type="checkbox" data-testid="paint-ref-show" checked={refs.show} onChange={() => refs.setShow(!refs.show)} />
      </label>
      <label className="row">
        <span className="note">透明度</span>
        <input
          type="range"
          className="grow"
          min={0}
          max={100}
          step={5}
          value={Math.round(refs.alpha * 100)}
          data-testid="paint-ref-alpha"
          onChange={(event) => refs.setAlpha(Number(event.currentTarget.value) / 100)}
        />
        <span className="note val" data-testid="paint-ref-alpha-value">{Math.round(refs.alpha * 100)}%</span>
      </label>
      <p className="note" data-testid="paint-ref-note">
        {refs.note}
      </p>
    </DockFrame>
  );
}
