// 整层不透明度（M3-03，抄 draw 的 `layerOpacity` 0–100 滑杆）：拖动中实时改画布，
// 松手收掉会话（`editLive` 同层一个会话 → 一步撤销）。P2 从 `PaintLayers.tsx` 搬出。
import { useState } from 'react';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';
import type { Layer } from './layers-model.ts';

type OpacityEdit = LayerEdit & { readonly k: 'layerOpacity' };

export function LayerOpacity({ layer, onPreview, onCommit }: {
  readonly layer: Layer | null;
  /** 拖动中：只改本地预览（不写盘）。 */
  readonly onPreview: (edit: OpacityEdit) => void;
  /** 松手：把最终值写一次盘（一次编辑 = 一步撤销）。 */
  readonly onCommit: (edit: OpacityEdit) => void;
}) {
  // 拖动中的值先落在本地：`layer.opacity` 是已提交值，不跟手，靠它会让滑块弹回去、
  // 松手提交的也是旧值（§6：拖动只预览、松手才写一次）。
  const [draft, setDraft] = useState<{ id: string; value: number } | null>(null);
  const locked = layer?.locked === true;
  const pct = draft !== null && draft.id === layer?.id ? draft.value : Math.round((layer?.opacity ?? 1) * 100);
  const settle = (): void => {
    if (layer !== null) onCommit({ k: 'layerOpacity', layer: layer.id, opacity: pct / 100 });
    setDraft(null);
  };
  return (
    <div className="layer-tools" data-testid="paint-layer-opacity-row">
      <span className="muted" style={{ whiteSpace: 'nowrap' }}>不透明度</span>
      <input
        type="range"
        data-testid="paint-layer-opacity"
        aria-label="当前图层不透明度"
        min={0}
        max={100}
        step={1}
        value={pct}
        disabled={layer === null}
        title={layer === null ? '先选一层' : locked ? '图层已锁定（仍可调，draw 同口径）' : '整层不透明度：只影响渲染权重，不改部件颜色'}
        onChange={(event) => {
          if (layer === null) return;
          const next = Math.min(100, Math.max(0, Math.round(Number(event.target.value))));
          if (!Number.isFinite(next)) return;
          onPreview({ k: 'layerOpacity', layer: layer.id, opacity: next / 100 });
          setDraft({ id: layer.id, value: next });
        }}
        onPointerUp={settle}
        onKeyUp={settle}
        onBlur={settle}
        style={{ width: 110 }}
      />
      <span className="muted" data-testid="paint-layer-opacity-value">{pct}%</span>
    </div>
  );
}
