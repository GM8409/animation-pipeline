// 填色两块：色板（token）+ 填色（色值 + 填充 α）。P2 从 `PartBox.tsx` 切出。
//
// 填充透明度是滑杆：拖动中只进本地预览（`onStylePreview`），松手才写一条 `style`（照
// `PartAlphaField` / 平滑滑杆的通道）；以前每帧 `onStyle` 一次，拖一下写十来次盘、撤销只能回上一帧。
import { useRef } from 'react';
import { Field } from '../../components/ui/Field.tsx';
import { toHex6, withAlpha } from '../ops/paint-color.ts';
import type { PartStyle, PartPaint } from './part-box-model.ts';

export function PartFillFields({
  part,
  paint,
  onStyle,
  onStylePreview,
  onStyleCommit,
}: {
  readonly part: string;
  readonly paint: PartPaint;
  readonly onStyle: (part: string, style: PartStyle) => void;
  readonly onStylePreview?: (part: string, style: PartStyle) => void;
  readonly onStyleCommit?: (part: string, style: PartStyle) => void;
}) {
  const { shape, fill, token, palette } = paint;
  // 拖动中挂起的填色串：松手时提交它（重渲染后的 `shape.fill` 已是预览值，交出同一份）。
  const pending = useRef<string | null>(null);
  if (shape === null) return null;
  const live = onStylePreview !== undefined && onStyleCommit !== undefined;
  const previewFill = (pct: number): void => {
    const next = withAlpha(shape.fill, pct / 100);
    if (!live) {
      onStyle(part, { fill: next });
      return;
    }
    pending.current = next;
    onStylePreview(part, { fill: next });
  };
  const settleFill = (): void => {
    const next = pending.current;
    pending.current = null;
    if (next !== null && onStyleCommit !== undefined) onStyleCommit(part, { fill: next });
  };
  return (
    <>
      <Field label="色板">
        <select
          className="mini"
          style={{ width: '100%', flex: 1 }}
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
      {/* 平铺：色块 + 透明度滑杆 + 数值（`.row` 里只认 span 标签 / input / b，套一层 span 会被压成 52px） */}
      <Field label="填色">
        <input
          type="color"
          data-testid="part-fill-color"
          aria-label={`${part} 填色`}
          value={toHex6(fill)}
          onChange={(event) => onStyle(part, { fill: withAlpha(event.target.value, fill.a) })}
        />
        <input
          type="range"
          data-testid="part-fill-alpha"
          aria-label={`${part} 填充透明度`}
          min={0}
          max={100}
          value={Math.round(fill.a * 100)}
          onChange={(event) => previewFill(Number(event.currentTarget.value))}
          onPointerUp={settleFill}
          onKeyUp={settleFill}
          onBlur={settleFill}
        />
        <b className="val">{Math.round(fill.a * 100)}%</b>
      </Field>
    </>
  );
}
