// 描边 / 线宽 / 平滑：P2 从 `PartBox.tsx` 切出。三块都只读 `shape` 与 `stroke`。
import { useRef } from 'react';
import { Field } from '../../components/ui/Field.tsx';
import { LiveNumberField } from '../../components/ui/LiveNumberField.tsx';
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
  /** 平滑滑杆拖动：只进预览，不落盘。 */
  readonly onStylePreview?: (part: string, style: PartStyle) => void;
  readonly onStyleCommit?: (part: string, style: PartStyle) => void;
}) {
  const { shape, stroke, tensionPct } = paint;
  if (shape === null) return null;
  // 松手提交时要拿得到最后一次拖动值：onChange 先记，松手后清掉；
  // 没改过值（只点一下 / 失焦）不提交，避免多写一次盘。
  const lastTension = useRef<number | null>(null);
  const settleTension = (): void => {
    const next = lastTension.current;
    lastTension.current = null;
    if (next !== null) onStyleCommit?.(part, { tension: next });
  };
  return (
    <>
      {/* 平铺：勾选 + 色块（`.row` 只认 span 标签 / input / b，外面套 span 会被压成 52px） */}
      <Field label="描边">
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
        />
      </Field>
      <Field label="线宽">
        <LiveNumberField
          label={`${part} 线宽`}
          testId="part-line-width"
          value={shape.lineWidth ?? 1}
          step={0.5}
          min={0}
          onPreview={onStylePreview === undefined ? undefined : (next) => onStylePreview(part, { lineWidth: next })}
          onCommit={(next) => (onStyleCommit ?? onStyle)(part, { lineWidth: next })}
        />
      </Field>
      {shape.points === undefined ? null : (
        <Field label="平滑">
          <input
            type="range"
            data-testid="part-tension"
            aria-label={`${part} 平滑`}
            min={0}
            max={50}
            value={tensionPct}
            onChange={(event) => {
              const next = Number(((Number(event.currentTarget.value) / 50) * 1.6).toFixed(2));
              lastTension.current = next;
              onStylePreview?.(part, { tension: next });
            }}
            onPointerUp={settleTension}
            onKeyUp={settleTension}
            onBlur={settleTension}
          />
          <b className="val">{tensionPct}%</b>
        </Field>
      )}
    </>
  );
}
