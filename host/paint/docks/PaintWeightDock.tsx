// B8m · 归点坞：开笔刷、添加 / 移除、0 权、笔刷大小、影响半径、范围应用与统计
//
// 只吃 `PaintWeightHandle` 与骨节点；写盘回调仍由 `PaintShell` 递进来（`onBone` 走草稿）。
//
// P2：方式那一行 + 统计留在壳里，两种模式的字段与两个预览开关 → `WeightFields.tsx`。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { WeightBrushFields, WeightOverlays, WeightRangeFields } from './WeightFields.tsx';
import type { PaintWeightDockProps } from './weight-dock-model.ts';

export function PaintWeightDock({ weight, node, path, onBone }: PaintWeightDockProps) {
  const summary = weight.view;
  return (
    <DockFrame id="weight" title="归点">
      <div className="row" style={{ alignItems: 'center' }}>
        <span className="muted">方式</span>
        <button
          type="button"
          data-testid="paint-weight-method-range"
          data-on={weight.method === 'range' ? '1' : '0'}
          onClick={() => weight.setMethod('range')}
        >
          范围
        </button>
        <button
          type="button"
          data-testid="paint-weight-brush"
          data-on={weight.method === 'brush' ? '1' : '0'}
          disabled={!weight.active && !weight.canActivate}
          title={weight.active ? '退出归点笔刷（回范围）' : (weight.canActivate ? '进入归点笔刷' : weight.reason)}
          onClick={() => weight.setMethod('brush')}
        >
          手动
        </button>
        <span className="muted" data-testid="paint-weight-summary">
          {summary.total} 点 · 单 {summary.one} / 多 {summary.multi} / 空 {summary.off}
        </span>
      </div>
      {!weight.canActivate && !weight.active ? <p className="muted" style={{ margin: '4px 0' }}>{weight.reason}</p> : null}
      {weight.message === null ? null : (
        <p className="muted" data-testid="paint-weight-message" style={{ margin: '4px 0', color: '#d8b46a' }}>
          {weight.message}
        </p>
      )}
      {weight.method === 'brush' ? (
        <WeightBrushFields weight={weight} />
      ) : (
        <WeightRangeFields weight={weight} node={node} path={path} onBone={onBone} />
      )}
      <WeightOverlays weight={weight} />
      {node === null ? <p className="muted" style={{ margin: '6px 0 0' }}>先在骨架树里选一根骨。</p> : null}
    </DockFrame>
  );
}
