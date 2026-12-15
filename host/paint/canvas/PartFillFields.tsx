// 填色两块：色板（token）+ 填色（色值 + 填充 α）。P2 从 `PartBox.tsx` 切出。
import { Field } from '../../components/ui/Field.tsx';
import { toHex6, withAlpha } from '../ops/paint-color.ts';
import type { PartStyle, PartPaint } from './part-box-model.ts';

export function PartFillFields({
  part,
  paint,
  onStyle,
}: {
  readonly part: string;
  readonly paint: PartPaint;
  readonly onStyle: (part: string, style: PartStyle) => void;
}) {
  const { shape, fill, token, palette } = paint;
  if (shape === null) return null;
  return (
    <>
      <Field label="色板">
        <select
          className="sel"
          data-testid="part-fill-token"
          aria-label={`${part} 色板`}
          title="色板：选一个 token 就用它的色值填（保留当前填充透明度）；手调色后回到「自定义」"
          value={token}
          onChange={(event) => {
            const next = palette[event.target.value];
            if (next !== undefined) onStyle(part, { fill: withAlpha(next, fill.a) });
          }}
        >
          <option value="">自定义 / {toHex6(fill)}</option>
          {Object.keys(palette).map((key) => (
            <option key={key} value={key}>{key} · {palette[key]}</option>
          ))}
        </select>
      </Field>
      <Field label="填色">
        <span className="pair">
          <input
            type="color"
            className="swatch"
            data-testid="part-fill-color"
            aria-label={`${part} 填色`}
            value={toHex6(fill)}
            onChange={(event) => onStyle(part, { fill: withAlpha(event.target.value, fill.a) })}
          />
          <input
            type="range"
            className="grow"
            data-testid="part-fill-alpha"
            aria-label={`${part} 填充透明度`}
            min={0}
            max={100}
            value={Math.round(fill.a * 100)}
            onChange={(event) => onStyle(part, { fill: withAlpha(shape.fill, Number(event.target.value) / 100) })}
          />
          <span className="muted val">
            {Math.round(fill.a * 100)}%
          </span>
        </span>
      </Field>
    </>
  );
}
