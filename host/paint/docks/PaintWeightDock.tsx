// B8m · 归点坞：开笔刷、添加 / 移除、0 权、笔刷大小、影响半径、范围应用与统计
//
// 只吃 `PaintWeightHandle` 与骨节点；写盘回调仍由 `PaintShell` 递进来（`onBone` 走草稿）。
//
// P2：方式那一行 + 统计留在壳里，两种模式的字段 → `WeightFields.tsx`。
// 布局：方式 → 模式控件（笔刷大小/半径 + 2×2 按钮）→ 说明文案。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { WeightBrushFields, WeightRangeFields } from './WeightFields.tsx';
import type { BoneEdit, BoneNode } from '../../../runtime/bones.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

// 归点坞的入参：只被本组件使用，跟壳放一起。
type PaintWeightDockProps = {
  readonly weight: PaintWeightHandle;
  readonly node: BoneNode | null;
  readonly path: string;
  readonly onBone: (path: string, change: { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }) => void;
  readonly onBoneLive?: (path: string, change: BoneEdit, session: string) => void;
  readonly onBoneLiveEnd?: () => void;
};

export function PaintWeightDock({ weight, node, path, onBone, onBoneLive, onBoneLiveEnd }: PaintWeightDockProps) {
  const summary = weight.view;
  return (
    <DockFrame id="weight" title="归点">
      {/* draw 的二选一用 `.seg`（app.css 1286：分段按钮组，`.dock .row .seg` 正好允许放进 `.row`）。
          以前是两颗 `.btn` 直接塞 `.row`，draw 里既没有 `.btn` 也轮不到 `.btns button` → 白底。 */}
      <div className="row">
        <span>方式</span>
        <div className="seg">
          <button
            type="button"
            className={weight.method === 'range' ? 'on' : undefined}
            data-testid="paint-weight-method-range"
            data-on={weight.method === 'range' ? '1' : undefined}
            onClick={() => weight.setMethod('range')}
          >
            范围
          </button>
          <button
            type="button"
            className={weight.method === 'brush' ? 'on' : undefined}
            data-testid="paint-weight-brush"
            data-on={weight.method === 'brush' ? '1' : undefined}
            disabled={!weight.active && !weight.canActivate}
            title={weight.active ? '退出归点笔刷（回范围）' : (weight.canActivate ? '进入归点笔刷' : weight.reason)}
            onClick={() => weight.setMethod('brush')}
          >
            手动
          </button>
        </div>
      </div>
      {weight.method === 'brush' ? (
        <WeightBrushFields weight={weight} />
      ) : (
        <WeightRangeFields weight={weight} node={node} path={path} onBone={onBone} onBoneLive={onBoneLive} onBoneLiveEnd={onBoneLiveEnd} />
      )}
      <p className="note" data-testid="paint-weight-help">
        范围：按影响半径把当前骨写进它绑定实例的点（半径外摘掉当前骨）；手动：在笔刷里涂抹，只加/减当前骨。
      </p>
      <p className="note" data-testid="paint-weight-summary">
        {summary.total} 点 · 单 {summary.one} / 多 {summary.multi} / 空 {summary.off}
      </p>
      {!weight.canActivate && !weight.active ? <p className="note">{weight.reason}</p> : null}
      {weight.message === null ? null : (
        <p className="note" data-testid="paint-weight-message" style={{ color: 'var(--warn)' }}>
          {weight.message}
        </p>
      )}
      {node === null ? <p className="note">先在骨架树里选一根骨。</p> : null}
    </DockFrame>
  );
}