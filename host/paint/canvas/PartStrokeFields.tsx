// 描边 / 线宽 / 平滑：P2 从 `PartBox.tsx` 切出。三块都只读 `shape` 与 `stroke`。
import { useRef } from 'react';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { parseColor, toHex6, withAlpha } from '../ops/paint-color.ts';
import type { PartStyle, PartPaint } from './part-box-model.ts';

/** 没描边时色块显示什么：draw 的 `#strokeColor` 也是给一个深色占位，开关一勾就落这个值。 */
const FALLBACK_STROKE = '#1c2431';

export function PartStrokeFields({
  part,
  paint,
  onStyle,
  onStylePreview,
  onStyleCommit,
}: {
  readonly part: string;
  readonly paint: PartPaint;
  readonly onStyle: (part: string, style: PartStyle) => void;
  /** 平滑滑块拖动：只进预览，不落盘。 */
  readonly onStylePreview?: (part: string, style: { readonly tension?: number | null }) => void;
  readonly onStyleCommit?: (part: string, style: { readonly tension?: number | null }) => void;
}) {
  const { shape, stroke, tensionPct } = paint;
  if (shape === null) return null;
  // 松手提交时要拿得到最后一次拖动值：onChange 先记，onPointerUp 再交。
  const lastTension = useRef<number | null>(null);
  return (
    <>
      <Field label="描边">
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="checkbox"
            data-testid="part-stroke-on"
            aria-label={`${part} 描边开关`}
            checked={stroke !== null}
            onChange={(event) => onStyle(part, { stroke: event.target.checked ? withAlpha(shape.stroke ?? FALLBACK_STROKE, stroke?.a ?? 1) : null })}
          />
          <input
            type="color"
            data-testid="part-stroke-color"
            aria-label={`${part} 描边色`}
            disabled={stroke === null}
            value={toHex6(stroke ?? parseColor(FALLBACK_STROKE)!)}
            onChange={(event) => onStyle(part, { stroke: withAlpha(event.target.value, stroke?.a ?? 1) })}
            style={{ width: 34, height: 24, padding: 0, border: 'none', background: 'none' }}
          />
        </span>
      </Field>
      <Field label="线宽">
        <NumberInput
          label={`${part} 线宽`}
          testId="part-line-width"
          value={shape.lineWidth ?? 1}
          step={0.5}
          min={0}
          onCommit={(next) => onStyle(part, { lineWidth: next })}
        />
      </Field>
      {shape.points === undefined ? null : (
        <Field label="平滑">
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              type="range"
              data-testid="part-tension"
              aria-label={`${part} 平滑`}
              min={0}
              max={50}
              value={tensionPct}
              onChange={(event) => {
                lastTension.current = Number(((Number(event.target.value) / 50) * 1.6).toFixed(2));
                onStylePreview?.(part, { tension: lastTension.current });
              }}
              onPointerUp={() => {
                if (lastTension.current !== null) onStyleCommit?.(part, { tension: lastTension.current });
              }}
              style={{ flex: 1 }}
            />
            <span className="muted" style={{ width: 38, textAlign: 'right' }}>
              {tensionPct}%
            </span>
          </span>
        </Field>
      )}
    </>
  );
}
