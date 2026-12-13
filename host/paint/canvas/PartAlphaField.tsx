// 素材自带透明度（M3-07）：拖动只改本地预览，松手/失焦/键盘松手才写一次盘（一次编辑 = 一步撤销）。
import { Field } from '../../components/atoms/Field.tsx';

export function PartAlphaField({
  part,
  alpha,
  onAlpha,
  onAlphaEnd,
}: {
  readonly part: string;
  readonly alpha: number;
  readonly onAlpha?: (part: string, alpha: number) => void;
  readonly onAlphaEnd?: (part: string, alpha: number) => void;
}) {
  const pct = Math.round(alpha * 100);
  const read = (event: { currentTarget: EventTarget & { value: string } }): number => Number(event.currentTarget.value) / 100;
  return (
    <Field label="透明度">
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          type="range"
          data-testid="part-alpha"
          aria-label={`${part} 透明度`}
          title="素材自带的整体透明度（draw `shape.alpha`）：与剪辑里的实例透明度相乘"
          min={0}
          max={100}
          value={pct}
          onChange={(event) => onAlpha?.(part, read(event))}
          onPointerUp={(event) => onAlphaEnd?.(part, read(event))}
          onKeyUp={(event) => onAlphaEnd?.(part, read(event))}
          onBlur={(event) => onAlphaEnd?.(part, read(event))}
          style={{ flex: 1 }}
        />
        <span className="muted" data-testid="part-alpha-value" style={{ width: 38, textAlign: 'right' }}>
          {pct}%
        </span>
      </span>
    </Field>
  );
}
