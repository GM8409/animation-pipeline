// 对象态「实例属性」的按画法字段组件表：PartBox 只查 PART_UI.panel → PART_PANELS，
// 这里把形状字段、手绘说明、无附加字段三种面板登记齐。新增画法时漏挂面板会编译报错。
import type { ComponentType } from 'react';
import { Field } from '../../components/ui/Field.tsx';
import { LiveNumberField } from '../../components/ui/LiveNumberField.tsx';
import { PartFillFields } from './PartFillFields.tsx';
import { PartStrokeFields } from './PartStrokeFields.tsx';
import { PartPointFields } from './PartPointFields.tsx';
import type { PartPanelProps } from './part-box-model.ts';
import type { PartUiPanel } from '../ops/part-view.ts';

/** 几何（shape）面板：圆角 + 填色 / 描边，中间夹公共的透明度 / 绑定区，最后接点状态与拆面。 */
function ShapePanel(props: PartPanelProps) {
  const { paint, shape, afterStyle } = props;
  if (shape === null) return <>{afterStyle}</>;
  return (
    <>
      {shape.radius === undefined ? null : (
        <Field label="圆角">
          <LiveNumberField
            label={`${props.part} 圆角`}
            testId="part-radius"
            value={shape.radius}
            step={2}
            min={0}
            onPreview={props.onRadiusPreview === undefined ? undefined : (next) => props.onRadiusPreview?.(props.part, next)}
            onCommit={(next) => (props.onRadiusCommit ?? props.onRadius)(props.part, next)}
          />
        </Field>
      )}
      <PartFillFields
        part={props.part}
        paint={paint}
        onStyle={props.onStyle}
        onStylePreview={props.onStylePreview}
        onStyleCommit={props.onStyleCommit}
      />
      <PartStrokeFields
        part={props.part}
        paint={paint}
        onStyle={props.onStyle}
        onStylePreview={props.onStylePreview}
        onStyleCommit={props.onStyleCommit}
      />
      {afterStyle}
      <PartPointFields
        proto={paint.proto}
        part={props.part}
        paint={paint}
        facePick={props.facePick ?? null}
        onSplitFacePick={props.onSplitFacePick}
        onDelete={props.onDelete}
        deleteAction={props.deleteAction}
      />
    </>
  );
}

/** 手绘（paint）面板：透明度 / 绑定之后接只读说明。 */
function PaintPanel(props: PartPanelProps) {
  return (
    <>
      {props.afterStyle}
      {props.note === undefined ? null : <p className="note" data-testid="part-paint-only">{props.note}</p>}
    </>
  );
}

/** 文字 / 图片：目前没有专属字段，只保留公共壳（名称、盒、透明度、绑定）。 */
function NonePanel(props: PartPanelProps) {
  return <>{props.afterStyle}</>;
}

export const PART_PANELS: { readonly [K in PartUiPanel]: ComponentType<PartPanelProps> } = {
  shape: ShapePanel,
  paint: PaintPanel,
  none: NonePanel,
};