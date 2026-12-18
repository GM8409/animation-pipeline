// 实例属性：名称、盒、圆角、样式（填色 / 描边 / 透明度）、底部绑定区、点状态与操作。
//
// 绑定区按 draw `#dock-shape` 的落点放在样式之后（可编辑属性最底部），未绑定时整块隐藏；
// 单骨 / 多骨统一为「绑定 · n」+ 横排胶囊标签（类型 + 骨名 + ✕），点胶囊解绑当前骨关系
// （`actions.onUnbind([part], [bone])`）；与选中列表 / 编辑态 / 骨架态的绑定胶囊同一套皮肤。
//
// draw 的 `shape` 坞还多「拆分」：拆分要先有"拆出选中面"的编辑子态，暂不在对象态给假按钮。
// 「透明度」（M3-07）已经补上：那是 draw 的 `shape.alpha`，素材自带的那种透，
// 与剪辑侧的 `InstanceView.alpha` 相乘（arch-1.7 D2 的口径），两边都不改写对方。
//
// P2 再拆：类型与样式推导 → `part-box-model.ts`，填色 / 描边 / 点状态三组字段各一份组件。
// 这里只剩"外壳"：名称、盒、圆角、三组样式字段，再把绑定区与状态按顺序摆好。
import { Field } from '../../components/ui/Field.tsx';
import { LiveNumberField } from '../../components/ui/LiveNumberField.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import { PartAlphaField } from './PartAlphaField.tsx';
import { PartFillFields } from './PartFillFields.tsx';
import { PartStrokeFields } from './PartStrokeFields.tsx';
import { PartPointFields } from './PartPointFields.tsx';
import { paintOf } from './part-box-model.ts';
import type { PartBoxProps } from './part-box-model.ts';
import { BindChip } from '../docks/BindChip.tsx';

export type { PartBoxProps, PartStyle } from './part-box-model.ts';

const KEYS = ['x', 'y', 'w', 'h'] as const;

export function PartBox(props: PartBoxProps) {
  const {
    found, part, onBox, onBoxPreview, onBoxCommit, onRadius, onRadiusPreview, onRadiusCommit,
    onStyle, onStylePreview, onStyleCommit, onRename, onDelete, onUnbind, onAlpha, onAlphaEnd,
  } = props;
  const paint = paintOf(found, part);
  if (paint === undefined) return null;
  const def = found.proto.engine === 'fig' ? found.proto.parts.find((item) => item.id === part) : undefined;
  if (def === undefined) return null;
  const box = def.box;
  const radius = def.paint.type === 'shape' ? def.paint.radius : undefined;
  const binds = def.binds !== undefined && def.binds.length > 0 ? def.binds : def.bone === undefined ? [] : [def.bone];
  return (
    <div data-testid="part-box" data-part={part}>
      <Field label="名称">
        <TextInput
          label={`${part} 名称`}
          testId="part-name"
          value={def.name ?? null}
          placeholder={part}
          onCommit={(next) => onRename(part, next === null || next.trim() === '' ? null : next.trim())}
        />
      </Field>
      {/* 盒：四个数值走 `.box-grid`（2×2）。draw 的 `.row` 只认"标签 + 一个控件 + 一个数值"，
          一条行里塞四个框时每个只剩 40px，数值被自己裁成"3l"。分成两列就够读。 */}
      <Field label="盒">
        <span className="box-grid">
          {KEYS.map((key) => (
            <LiveNumberField
              key={key}
              label={`${part} ${key}`}
              testId={`part-${key}`}
              value={box[key]}
              step={key === 'w' || key === 'h' ? 5 : 2}
              min={key === 'w' || key === 'h' ? 1 : undefined}
              unit={key}
              onPreview={onBoxPreview === undefined ? undefined : (next) => onBoxPreview(part, { ...box, [key]: next })}
              onCommit={(next) => (onBoxCommit ?? onBox)(part, { ...box, [key]: next })}
            />
          ))}
        </span>
      </Field>
      {radius === undefined ? null : (
        <Field label="圆角">
          <LiveNumberField
            label={`${part} 圆角`}
            testId="part-radius"
            value={radius}
            step={2}
            min={0}
            onPreview={onRadiusPreview === undefined ? undefined : (next) => onRadiusPreview(part, next)}
            onCommit={(next) => (onRadiusCommit ?? onRadius)(part, next)}
          />
        </Field>
      )}
      <PartFillFields part={part} paint={paint} onStyle={onStyle} onStylePreview={onStylePreview} onStyleCommit={onStyleCommit} />
      <PartStrokeFields part={part} paint={paint} onStyle={onStyle} onStylePreview={onStylePreview} onStyleCommit={onStyleCommit} />
      <PartAlphaField part={part} alpha={def.alpha ?? 1} onAlpha={onAlpha} onAlphaEnd={onAlphaEnd} />
      {binds.length === 0 ? null : (
        <div className="part-bind-sect" data-testid="part-bind-sect">
          <div className="skbound-head">绑定<span className="skbound-count">· {binds.length}</span></div>
          <div className="selection-chips">
            {binds.map((bone) => (
              <BindChip
                key={bone}
                kind="骨"
                name={bone}
                nameTestId={binds.length === 1 ? 'part-bind-status' : undefined}
                rowTestId={`part-bind-${bone}`}
                dataBone={bone}
                action="unbind"
                testId={binds.length === 1 ? 'part-unbind' : `part-unbind-${bone}`}
                title={onUnbind === undefined
                  ? `绑定骨 ${bone}`
                  : `解除 ${part} 与骨 ${bone} 的绑定：几何停在原处，不再跟这根系骨`}
                onClick={onUnbind === undefined ? undefined : () => onUnbind(part, bone)}
              />
            ))}
          </div>
        </div>
      )}
      {def.paint.type === 'paint' ? (
        <p className="note" data-testid="part-paint-only">
          手绘实例是一组笔迹，不可编辑点线面；对象模式可整体移动、拖角缩放。要加笔迹就进编辑态选中它再点手绘继续画。
        </p>
      ) : null}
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
