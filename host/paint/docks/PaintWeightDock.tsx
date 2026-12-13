// B8m · 归点坞：开笔刷、添加 / 移除、0 权、笔刷大小、影响半径、范围应用与统计
//
// 只吃 `PaintWeightHandle` 与骨节点；写盘回调仍由 `PaintShell` 递进来（`onBone` 走草稿）。
import type { BoneNode } from '../../../runtime/bones.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';

export function PaintWeightDock({
  weight,
  node,
  path,
  onBone,
}: {
  readonly weight: PaintWeightHandle;
  readonly node: BoneNode | null;
  readonly path: string;
  readonly onBone: (path: string, change: { readonly k: 'wtR'; readonly bone: string; readonly wtR: number }) => void;
}) {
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
        <>
          <div className="row" style={{ marginTop: 6 }}>
            <button type="button" data-testid="paint-weight-add" data-on={weight.weightMode === 'add' ? '1' : '0'} onClick={() => weight.setWeightMode('add')}>
              添加影响
            </button>
            <button type="button" data-testid="paint-weight-remove" data-on={weight.weightMode === 'remove' ? '1' : '0'} onClick={() => weight.setWeightMode('remove')}>
              移除影响（Alt）
            </button>
          </div>
          <div className="row" style={{ marginTop: 6 }}>
            <button type="button" data-testid="paint-weight-normal" data-on={weight.weightKind === 'normal' ? '1' : '0'} onClick={() => weight.setWeightKind('normal')}>
              正常
            </button>
            <button type="button" data-testid="paint-weight-zero" data-on={weight.weightKind === 'zero' ? '1' : '0'} onClick={() => weight.setWeightKind('zero')}>
              0 权
            </button>
          </div>
          <label className="row" style={{ marginTop: 8, alignItems: 'center' }}>
            <span>笔刷大小</span>
            <input
              type="range"
              data-testid="paint-weight-radius"
              min={0.02}
              max={0.4}
              step={0.01}
              value={weight.radiusRatio}
              onChange={(event) => weight.setRadius(Number(event.currentTarget.value))}
              style={{ flex: 1 }}
            />
            <span className="muted">{weight.radiusRatio.toFixed(2).replace(/^0/, '')}</span>
          </label>
        </>
      ) : (
        <>
          <label className="row" style={{ marginTop: 6, alignItems: 'center' }}>
            <span>影响半径</span>
            <input
              key={`${node?.id ?? ''}:${node?.wtR ?? 0}`}
              type="number"
              data-testid="paint-weight-wtr"
              min={0}
              step={0.01}
              defaultValue={node?.wtR ?? 0}
              disabled={node === null}
              onBlur={(event) => {
                if (node === null) return;
                const value = Math.max(0, Number(event.currentTarget.value) || 0);
                if (value !== (node.wtR ?? 0)) onBone(path, { k: 'wtR', bone: node.id, wtR: value });
              }}
              style={{ width: 72 }}
            />
          </label>
          <label className="row" style={{ marginTop: 6, alignItems: 'center' }}>
            <span>半径内</span>
            <b data-testid="paint-weight-rangecount">{weight.rangeCount} 点</b>
          </label>
          <div className="row" style={{ marginTop: 6 }}>
            <button type="button" data-testid="paint-weight-range" disabled={node === null || (node.wtR ?? 0) <= 0} onClick={weight.applyRange}>
              应用范围权重
            </button>
            <button type="button" data-testid="paint-weight-reset" disabled={!weight.canReset} onClick={weight.resetWeights}>
              重置权重
            </button>
          </div>
        </>
      )}
      <div className="row" style={{ marginTop: 6 }}>
        <label className="muted" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" data-testid="paint-weight-buffer" checked={weight.showBuffer} onChange={(event) => weight.setShowBuffer(event.currentTarget.checked)} />
          缓冲区
        </label>
        <label className="muted" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" data-testid="paint-weight-preoutline" checked={weight.showPreOutline} onChange={(event) => weight.setShowPreOutline(event.currentTarget.checked)} />
          前置轮廓
        </label>
      </div>
      {node === null ? <p className="muted" style={{ margin: '6px 0 0' }}>先在骨架树里选一根骨。</p> : null}
    </DockFrame>
  );
}
