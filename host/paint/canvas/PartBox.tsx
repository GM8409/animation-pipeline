// 实例属性：名称、盒、整体透明度、填色 + 填充 α、描边、线宽、平滑、点状态、删除。
//
// draw 的 `shape` 坞还多「拆分」：拆分要先有"拆出选中面"的编辑子态，暂不在对象态给假按钮。
// 「透明度」（M3-07）已经补上：那是 draw 的 `shape.alpha`，素材自带的那种透，
// 与剪辑侧的 `InstanceView.alpha` 相乘（arch-1.7 D2 的口径），两边都不改写对方。
//
// P2 再拆：类型与样式推导 → `part-box-model.ts`，填色 / 描边 / 点状态三组字段各一份组件。
// 这里只剩"外壳"：名称、透明度、盒、绑定行、圆角，再把三组字段按顺序摆好。
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import { PartAlphaField } from './PartAlphaField.tsx';
import { PartFillFields } from './PartFillFields.tsx';
import { PartStrokeFields } from './PartStrokeFields.tsx';
import { PartPointFields } from './PartPointFields.tsx';
import { paintOf } from './part-box-model.ts';
import type { PartBoxProps } from './part-box-model.ts';

export type { PartBoxProps, PartStyle } from './part-box-model.ts';

const KEYS = ['x', 'y', 'w', 'h'] as const;

export function PartBox(props: PartBoxProps) {
  const { found, part, onBox, onRadius, onStyle, onStylePreview, onStyleCommit, onRename, onDelete, onUnbind, onAlpha, onAlphaEnd } = props;
  const paint = paintOf(found, part);
  if (paint === undefined) return null;
  const def = found.proto.engine === 'fig' ? found.proto.parts.find((item) => item.id === part) : undefined;
  if (def === undefined) return null;
  const box = def.box;
  const radius = def.paint.type === 'shape' ? def.paint.radius : undefined;
  const binds = def.binds !== undefined && def.binds.length > 0 ? def.binds : def.bone === undefined ? [] : [def.bone];
  return (
    <div data-testid="part-box" data-part={part} style={{ marginTop: 6 }}>
      <Field label="名称">
        <TextInput
          label={`${part} 名称`}
          testId="part-name"
          value={def.name ?? null}
          placeholder={part}
          onCommit={(next) => onRename(part, next === null || next.trim() === '' ? null : next.trim())}
        />
      </Field>
      <PartAlphaField part={part} alpha={def.alpha ?? 1} onAlpha={onAlpha} onAlphaEnd={onAlphaEnd} />
      {KEYS.map((key) => (
        <Field key={key} label={key}>
          <NumberInput
            label={`${part} ${key}`}
            testId={`part-${key}`}
            value={box[key]}
            step={key === 'w' || key === 'h' ? 5 : 2}
            min={key === 'w' || key === 'h' ? 1 : undefined}
            onCommit={(next) => onBox(part, { ...box, [key]: next })}
          />
        </Field>
      ))}
      {/* 绑定行（draw 的 `#bindInfo` + `#unbindBtn`）：这块实例挂在哪根骨上，能不能一键解除。
          列表用 div 不用 Field——Field 是 label，里面放按钮会双触发。 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 0' }}>
        <span style={{ width: 56, flex: 'none', color: '#8a8a96' }}>绑定</span>
        <span className="muted" data-testid="part-bind-status" style={{ flex: 1 }}>
          {binds.length === 0 ? '未绑骨（不跟姿态）' : binds.join('、')}
        </span>
        {binds.length === 0 || onUnbind === undefined ? null : (
          <button type="button" data-testid="part-unbind" title={`把 ${part} 解绑：几何停在原处，不再跟姿态`} onClick={() => onUnbind(part)}>
            解除
          </button>
        )}
      </div>
      {radius === undefined ? null : (
        <Field label="圆角">
          <NumberInput label={`${part} 圆角`} testId="part-radius" value={radius} step={2} min={0} onCommit={(next) => onRadius(part, next)} />
        </Field>
      )}
      <PartFillFields part={part} paint={paint} onStyle={onStyle} />
      <PartStrokeFields part={part} paint={paint} onStyle={onStyle} onStylePreview={onStylePreview} onStyleCommit={onStyleCommit} />
      <PartPointFields
        proto={paint.proto}
        part={part}
        paint={paint}
        facePick={props.facePick ?? null}
        onSplitFacePick={props.onSplitFacePick}
        onDelete={onDelete}
        deleteAction={props.deleteAction}
      />
    </div>
  );
}
