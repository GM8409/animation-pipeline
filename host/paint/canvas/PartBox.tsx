// 实例属性：名称、盒、整体透明度、填色 + 填充 α、描边、线宽、平滑、点状态、删除。
//
// draw 的 `shape` 坞还多「拆分」：拆分要先有“拆出选中面”的编辑子态，暂不在对象态给假按钮。
// 「透明度」（M3-07）已经补上：那是 draw 的 `shape.alpha`，素材自带的那种透，
// 与剪辑侧的 `InstanceView.alpha` 相乘（arch-1.7 D2 的口径），两边都不改写对方。
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';
import { parseColor, toHex6, withAlpha } from '../ops/paint-color.ts';
import { weightStatusOf } from '../../../runtime/interpreters/fig-weight.ts';
import type { PartWeightState } from '../../../runtime/interpreters/fig-weight.ts';
import { paletteOf } from '../../../runtime/interpreters/fig-palette.ts';

export interface PartStyle {
  readonly fill?: string | null;
  readonly stroke?: string | null;
  readonly lineWidth?: number | null;
  readonly tension?: number | null;
}

const pct = (value: number): string => `${Math.round(value * 100)}%`;

/** 「点状态」两行：上面是拓扑（点 / 面 / 线），下面是权重（draw 的 单骨 / 混合 / 无权重）。 */
const WEIGHT_LABEL: Readonly<Record<PartWeightState, string>> = {
  none: '无权重（不跟姿态）',
  one: '单骨',
  multi: '混合',
};

export function PartBox({
  found,
  part,
  onBox,
  onRadius,
  onStyle,
  onRename,
  onDelete,
  onUnbind,
  deleteAction,
  facePick = null,
  onSplitFacePick,
  onAlpha,
  onAlphaEnd,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string;
  readonly onBox: (part: string, box: Box) => void;
  readonly onRadius: (part: string, radius: number) => void;
  readonly onStyle: (part: string, style: PartStyle) => void;
  /** 素材自带透明度（M3-07）：拖动中只改本地预览（不写盘）。 */
  readonly onAlpha?: (part: string, alpha: number) => void;
  /** 松手：把最终值写一次盘（一次编辑 = 一步撤销）。 */
  readonly onAlphaEnd?: (part: string, alpha: number) => void;
  readonly onRename: (part: string, name: string | null) => void;
  readonly onDelete: (part: string) => void;
  /** 解除这块实例的绑定（draw `#unbindBtn`）：几何停在原处，不再跟姿态。 */
  readonly onUnbind?: (part: string) => void;
  readonly deleteAction?: { readonly enabled: boolean; readonly reason: string };
  /** 对象态拆面拾取（M1-09）：进拾取后点这块上的面拆成新部件。 */
  readonly facePick?: string | null;
  readonly onSplitFacePick?: (part: string) => void;
}) {
  if (found.proto.engine !== 'fig') return null;
  const def = found.proto.parts.find((item) => item.id === part);
  if (def === undefined) return null;
  const box = def.box;
  const paint = def.paint;
  const radius = paint.type === 'shape' ? paint.radius : undefined;
  const shape = paint.type === 'shape' ? paint : null;
  const fill = parseColor(shape?.fill) ?? parseColor('#e8e8ef')!;
  const stroke = parseColor(shape?.stroke);
  const keys = ['x', 'y', 'w', 'h'] as const;
  const binds = def.binds !== undefined && def.binds.length > 0
    ? def.binds
    : def.bone === undefined ? [] : [def.bone];
  const tension = shape?.tension ?? 0;
  // 色板（M3-06）：draw `#fillToken` 只在 fill 本身就是 token 时选中它；选中后写的是色值 + α，
  // 与 draw 的 `withAlpha(colorOf(v), fillAlphaOf(sh))` 同一口径（token 不是第二套颜色字段）。
  const palette = paletteOf(found.proto);
  const token = shape?.fill !== undefined && palette[shape.fill] !== undefined ? shape.fill : '';
  const tensionPct = Math.round((tension / 1.6) * 50);
  const faceCount = shape === null ? 0 : (shape.faces?.length ?? (shape.points !== undefined && shape.wires === undefined ? 1 : 0));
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
      <Field label="透明度">
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="range"
            data-testid="part-alpha"
            aria-label={`${part} 透明度`}
            title="素材自带的整体透明度（draw `shape.alpha`）：与剪辑里的实例透明度相乘"
            min={0}
            max={100}
            value={Math.round((def.alpha ?? 1) * 100)}
            onChange={(event) => onAlpha?.(part, Number(event.target.value) / 100)}
            onPointerUp={(event) => onAlphaEnd?.(part, Number(event.currentTarget.value) / 100)}
            onKeyUp={(event) => onAlphaEnd?.(part, Number(event.currentTarget.value) / 100)}
            onBlur={(event) => onAlphaEnd?.(part, Number(event.currentTarget.value) / 100)}
            style={{ flex: 1 }}
          />
          <span className="muted" data-testid="part-alpha-value" style={{ width: 38, textAlign: 'right' }}>
            {Math.round((def.alpha ?? 1) * 100)}%
          </span>
        </span>
      </Field>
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
      {shape === null ? null : (
        <>
          <Field label="色板">
            <select
              data-testid="part-fill-token"
              aria-label={`${part} 色板`}
              title="色板：选一个 token 就用它的色值填（保留当前填充透明度）；手调色后回到「自定义」"
              value={token}
              onChange={(event) => {
                const next = palette[event.target.value];
                if (next !== undefined) onStyle(part, { fill: withAlpha(next, fill.a) });
              }}
              style={{ width: '100%' }}
            >
              <option value="">自定义 / {toHex6(fill)}</option>
              {Object.keys(palette).map((key) => (
                <option key={key} value={key}>{key} · {palette[key]}</option>
              ))}
            </select>
          </Field>
          <Field label="填色">
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="color"
                data-testid="part-fill-color"
                aria-label={`${part} 填色`}
                value={toHex6(fill)}
                onChange={(event) => onStyle(part, { fill: withAlpha(event.target.value, fill.a) })}
                style={{ width: 34, height: 24, padding: 0, border: 'none', background: 'none' }}
              />
              <input
                type="range"
                data-testid="part-fill-alpha"
                aria-label={`${part} 填充透明度`}
                min={0}
                max={100}
                value={Math.round(fill.a * 100)}
                onChange={(event) => onStyle(part, { fill: withAlpha(shape.fill, Number(event.target.value) / 100) })}
                style={{ flex: 1 }}
              />
              <span className="muted" style={{ width: 38, textAlign: 'right' }}>
                {pct(fill.a)}
              </span>
            </span>
          </Field>
          <Field label="描边">
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="checkbox"
                data-testid="part-stroke-on"
                aria-label={`${part} 描边开关`}
                checked={stroke !== null}
                onChange={(event) => onStyle(part, { stroke: event.target.checked ? withAlpha(shape.stroke ?? '#1c2431', stroke?.a ?? 1) : null })}
              />
              <input
                type="color"
                data-testid="part-stroke-color"
                aria-label={`${part} 描边色`}
                disabled={stroke === null}
                value={toHex6(stroke ?? parseColor('#1c2431')!)}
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
                  onChange={(event) => onStyle(part, { tension: Number(((Number(event.target.value) / 50) * 1.6).toFixed(2)) })}
                  style={{ flex: 1 }}
                />
                <span className="muted" style={{ width: 38, textAlign: 'right' }}>
                  {tensionPct}%
                </span>
              </span>
            </Field>
          )}
          <Field label="点状态">
            <span className="muted" data-testid="part-point-status">
              {shape.points?.length ?? 0} 点 · {faceCount} 面 · {shape.wires?.length ?? 0} 线
            </span>
          </Field>
          <Field label="权重">
            <span className="muted" data-testid="part-weight-status">
              {WEIGHT_LABEL[weightStatusOf(found.proto, part)]}
            </span>
          </Field>
          {faceCount < 2 ? null : (
            <button
              type="button"
              data-testid="part-face-split"
              style={{ width: '100%', marginTop: 6 }}
              title={`在这块实例上点一个面，它会被拆出新部件（Esc 取消）。要整件复制用「复制部件」`}
              onClick={() => onSplitFacePick?.(part)}
            >
              {facePick === part ? '点一个面…（Esc 取消）' : '拆出面…'}
            </button>
          )}
          <button type="button" data-testid="part-delete" style={{ width: '100%', marginTop: 6 }} disabled={deleteAction?.enabled === false} title={deleteAction?.reason || '删除选中实例'} onClick={() => onDelete(part)}>
            删除选中实例
          </button>
        </>
      )}
    </div>
  );
}
