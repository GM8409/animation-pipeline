// B8h · 部件盒与圆角的数值面（B8j 从 PaintChrome 按行数拆出，职责没变）
//
// draw 对象态"拖角缩放"的数值入口；画布拖角是同一个 `{k:'box'}` 编辑（#081）。
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { Field } from '../components/atoms/Field.tsx';
import { NumberInput } from '../components/atoms/NumberInput.tsx';

export function PartBox({
  found,
  part,
  onBox,
  onRadius,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string;
  readonly onBox: (part: string, box: Box) => void;
  readonly onRadius: (part: string, radius: number) => void;
}) {
  if (found.proto.engine !== 'fig') return null;
  const def = found.proto.parts.find((item) => item.id === part);
  if (def === undefined) return null;
  const box = def.box;
  const paint = def.paint;
  const radius = paint.type === 'shape' ? paint.radius : undefined;
  const keys = ['x', 'y', 'w', 'h'] as const;
  return (
    <div data-testid="part-box" data-part={part} style={{ marginTop: 6 }}>
      {keys.map((key) => (
        <Field key={key} label={key}>
          <NumberInput
            label={`${part} ${key}`}
            testId={`part-${key}`}
            value={box[key]}
            step={key === 'w' || key === 'h' ? 5 : 2}
            min={key === 'w' || key === 'h' ? 1 : undefined}
            onCommit={(next) =>
              onBox(
                part,
                key === 'x' ? { ...box, x: next } : key === 'y' ? { ...box, y: next } : key === 'w' ? { ...box, w: next } : { ...box, h: next },
              )
            }
          />
        </Field>
      ))}
      {radius === undefined ? null : (
        <Field label="圆角">
          <NumberInput label={`${part} 圆角`} testId="part-radius" value={radius} step={2} min={0} onCommit={(next) => onRadius(part, next)} />
        </Field>
      )}
    </div>
  );
}
