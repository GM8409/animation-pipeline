// 实例属性：名称、盒，以及按画法从 PART_UI → PART_PANELS 查到的专属字段；
// 透明度、绑定区这些公共块由这里组装成 afterStyle 塞回原位置（保持既有排版顺序不变）。
import { Field } from '../../components/ui/Field.tsx';
import { LiveNumberField } from '../../components/ui/LiveNumberField.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import { PartAlphaField } from './PartAlphaField.tsx';
import { PART_PANELS } from './PartPanels.tsx';
import { paintOf } from './part-box-model.ts';
import type { PartBoxProps } from './part-box-model.ts';
import { partUiOf } from '../ops/part-view.ts';
import { BindChip } from '../docks/BindChip.tsx';

export type { PartBoxProps, PartStyle } from './part-box-model.ts';

const KEYS = ['x', 'y', 'w', 'h'] as const;

function PartBindSection({ part, binds, onUnbind }: {
  readonly part: string;
  readonly binds: readonly string[];
  readonly onUnbind?: PartBoxProps['onUnbind'];
}) {
  if (binds.length === 0) return null;
  return (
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
  );
}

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
  const binds = def.binds !== undefined && def.binds.length > 0 ? def.binds : def.bone === undefined ? [] : [def.bone];
  const ui = partUiOf(def.paint);
  const Panel = PART_PANELS[ui.panel];
  const afterStyle = (
    <>
      <PartAlphaField part={part} alpha={def.alpha ?? 1} onAlpha={onAlpha} onAlphaEnd={onAlphaEnd} />
      <PartBindSection part={part} binds={binds} onUnbind={onUnbind} />
    </>
  );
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
      <Panel
        part={part}
        paint={paint}
        shape={paint.shape}
        afterStyle={afterStyle}
        note={ui.note}
        onRadius={onRadius}
        onRadiusPreview={onRadiusPreview}
        onRadiusCommit={onRadiusCommit}
        onStyle={onStyle}
        onStylePreview={onStylePreview}
        onStyleCommit={onStyleCommit}
        facePick={props.facePick}
        onSplitFacePick={props.onSplitFacePick}
        onDelete={onDelete}
        deleteAction={props.deleteAction}
      />
    </div>
  );
}