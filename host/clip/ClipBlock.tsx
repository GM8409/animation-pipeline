// 时间轴上的「存在块」视觉（对齐旧 clip-shell.css `.behavior-block` + 旧 `.clip-block.on` 的像素规格）：
//
//   - 存在块：高 22px、1px 边框 + 圆角 5、青蓝渐变 `#3f8ea3 → #2d7087`、字 11px/20px 500、`#e7f4fa`；
//     选中 = 白底 `#eef2f6` 上内叠蓝块（`::before inset: 0 4px`，上下露 1px 白、左右露 5px 白）；
//   - 有动作条时向下长高（标题带 14px + 动作条 12px/条 + 2px 间隔），基础与骨姿态各占一条并行线；
//   - 同轨有更高的块时，本块由 `fillHeight` 撑满整行高度，块内标题/动作线随多余高度平分上下留白，避免空一段；
//   - 渐入 -->| / 渐出 |--> / 动作段 o---o / 关键帧 ♦ 均保留嵌入块内。
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ClipInstance } from '../../contract/schema/clip-core.ts';
import { instanceLabelOf } from '../../contract/schema/instance-kind.ts';
import { coreActionSegments, coreKeyTimes } from '../../contract/core-motion.ts';
import { blockOf } from './clip-scale.ts';

/** 存在块基础高度：旧 BehaviorTrack 的 BLOCK_H = 22。 */
export const BLOCK_H = 22;
/** 一行存在轨的内容高（块刚好占满轨道，不再加额外间距）。 */
export const ROW_H = 22;
/** 轨道之间的 1px 分割线高度（不额外制造空隙，只留分隔线）。 */
export const ROW_DIVIDER = 1;
/** 行区顶部内边距。 */
export const ROWS_PAD = 4;
/** 单条动作线高 / 并行子行步距。 */
export const ACTION_H = 12;
export const ACTION_ROW_H = 14;
/** 带动作条时顶部名字带的高度（给 11px 字留出完整一行）。 */
export const TITLE_H = 14;

export type ActionLaneKind = 'base' | 'bones';

const BASE_COLOR = '#6aa9ff';
const BONE_COLOR = '#d7a1ff';

/** 这个实例需要几条并行动作线（有基础段 / 有骨段各占一条，顺序固定：上蓝下紫）。 */
export function actionLanesOf(instance: ClipInstance): ActionLaneKind[] {
  const segments = coreActionSegments(instance);
  const lanes: ActionLaneKind[] = [];
  if (segments.some((segment) => segment.base)) lanes.push('base');
  if (segments.some((segment) => segment.bones)) lanes.push('bones');
  return lanes;
}

/** 块的内容高度：无动作条时 22（对齐旧 behavior-block）；有动作条时标题带 + 动作条 + 2px 底距。 */
export function rowHeightOf(instance: ClipInstance): number {
  const lanes = actionLanesOf(instance).length;
  if (lanes === 0) return BLOCK_H;
  const stackHeight = lanes * ACTION_H + (lanes - 1) * 2;
  return TITLE_H + stackHeight + 2;
}

function EnterFade({ width, height }: { readonly width: number; readonly height: number }) {
  const w = Math.max(width, 1);
  const y = height / 2;
  const tip = Math.max(1, w - 1);
  return (
    <svg className="clip-tl-fade-in" width={w} height={height} aria-hidden="true">
      <rect x={0} y={0} width={w} height={height} fill="rgba(96,176,224,0.10)" />
      <line x1={1} y1={y} x2={tip} y2={y} stroke="#8fd3f4" strokeWidth={1.2} />
      {w >= 6 ? <polygon points={`${tip},${y} ${Math.max(1, tip - 4)},${y - 2.6} ${Math.max(1, tip - 4)},${y + 2.6}`} fill="#8fd3f4" /> : null}
      <line x1={Math.max(0.5, w - 0.5)} y1={Math.max(1, y - 5)} x2={Math.max(0.5, w - 0.5)} y2={Math.min(height - 1, y + 5)} stroke="#8fd3f4" strokeWidth={1.2} />
    </svg>
  );
}

function ExitFade({ width, height }: { readonly width: number; readonly height: number }) {
  const w = Math.max(width, 1);
  const y = height / 2;
  const tip = Math.max(1, w - 1);
  return (
    <svg className="clip-tl-fade-out" width={w} height={height} aria-hidden="true">
      <rect x={0} y={0} width={w} height={height} fill="rgba(240,170,100,0.10)" />
      <line x1={0.5} y1={Math.max(1, y - 5)} x2={0.5} y2={Math.min(height - 1, y + 5)} stroke="#f0b27a" strokeWidth={1.2} />
      <line x1={1} y1={y} x2={tip} y2={y} stroke="#f0b27a" strokeWidth={1.2} />
      {w >= 6 ? <polygon points={`${tip},${y} ${Math.max(1, tip - 4)},${y - 2.6} ${Math.max(1, tip - 4)},${y + 2.6}`} fill="#f0b27a" /> : null}
    </svg>
  );
}

export interface ClipBlockProps {
  readonly instance: ClipInstance;
  readonly pps: number;
  readonly selected: boolean;
  readonly selectedKey: number | null;
  readonly dragging: boolean;
  /** 脱轨时块相对原行的纵向跟手位移（px）；0 = 没脱轨。 */
  readonly offsetY: number;
  readonly detached: boolean;
  readonly dropping: boolean;
  /** 所在轨道的行内容高（同轨最高块的高度）；本块比它矮时撑满到该高度。 */
  readonly fillHeight: number;
  readonly onDown: (event: ReactPointerEvent<HTMLDivElement>, instance: ClipInstance) => void;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;

export function ClipBlock({ instance, pps, selected, selectedKey, dragging, offsetY, detached, dropping, fillHeight, onDown }: ClipBlockProps) {
  const geo = blockOf(instance, pps);
  const segments = coreActionSegments(instance);
  const keyTimes = coreKeyTimes(instance);
  const lanes = actionLanesOf(instance);
  const intrinsicHeight = rowHeightOf(instance);
  const height = Math.max(intrinsicHeight, fillHeight);
  /** 被同轨更高块撑高时，多出来的高度平分到内容上下，保持视觉居中。 */
  const extraTop = (height - intrinsicHeight) / 2;
  const kindLabel = instanceLabelOf(instance);
  const stackTop = lanes.length === 0 ? 0 : TITLE_H;

  return (
    <div
      className="clip-tl-block existence-block"
      data-testid="existence-block"
      data-selected={selected ? '1' : '0'}
      data-actions={lanes.length === 0 ? '0' : '1'}
      data-filled={height > intrinsicHeight ? '1' : '0'}
      data-dragging={dragging ? '1' : '0'}
      data-detached={detached ? '1' : '0'}
      data-dropping={dropping ? '1' : '0'}
      data-id={instance.id}
      style={{
        left: geo.left,
        width: geo.width,
        height,
        transform: offsetY === 0 ? undefined : `translateY(${offsetY}px)`,
      }}
      title={
        `${instance.id}${kindLabel === '' ? '' : ` · ${kindLabel}`}：存在 ${Number(instance.existence.at.toFixed(2))}s → ` +
        `${Number((instance.existence.at + instance.existence.dur).toFixed(2))}s（${Number(instance.existence.dur.toFixed(2))}s）` +
        `${instance.existence.enter ? ` · 渐入 ${instance.existence.enter.dur}s` : ''}${instance.existence.exit ? ` · 渐出 ${instance.existence.exit.dur}s` : ''}`
      }
      onPointerDown={(event) => onDown(event, instance)}
    >
      <span className="clip-tl-name" style={{ top: extraTop }}>
        {instance.id}
        {kindLabel === '' ? '' : ` · ${kindLabel}`}
      </span>
      {geo.enterW > 0 ? (
        <span className="clip-tl-fade-wrap" title={`渐入 ${instance.existence.enter?.dur}s`}>
          <EnterFade width={geo.enterW} height={height} />
        </span>
      ) : null}
      {geo.exitW > 0 ? (
        <span className="clip-tl-fade-wrap clip-tl-fade-wrap-out" title={`渐出 ${instance.existence.exit?.dur}s`}>
          <ExitFade width={geo.exitW} height={height} />
        </span>
      ) : null}
      {lanes.map((kind, laneIndex) => {
        const color = kind === 'base' ? BASE_COLOR : BONE_COLOR;
        const laneSegments = segments.filter((segment) => segment[kind]);
        return (
          <div
            key={kind}
            className="clip-tl-action-lane"
            data-kind={kind}
            style={{ top: stackTop + extraTop + laneIndex * ACTION_ROW_H, height: ACTION_H }}
          >
            {laneSegments.map((segment) => {
              const x1 = segment.from * pps;
              const w = Math.max(0, (segment.to - segment.from) * pps);
              const segSelected = selectedKey !== null && (near(segment.from, selectedKey) || near(segment.to, selectedKey));
              return (
                <div
                  key={`${kind}-${segment.from}`}
                  className="clip-tl-action"
                  data-selected={segSelected ? '1' : '0'}
                  title={`${kind === 'base' ? '基础变换' : '骨姿态'} · ${Number(segment.from.toFixed(2))}s → ${Number(segment.to.toFixed(2))}s${segment.hold ? ' · 保持' : ''}`}
                  style={{ left: x1, width: w, height: ACTION_H, color }}
                >
                  <svg width={w} height={ACTION_H} aria-hidden="true">
                    <line
                      x1={0}
                      y1={6}
                      x2={w}
                      y2={6}
                      stroke={color}
                      strokeWidth={segSelected ? 2.4 : 1.8}
                      strokeDasharray={segment.hold ? '3 3' : undefined}
                    />
                    <circle cx={0} cy={6} r={2.6} fill={color} />
                    <circle cx={w} cy={6} r={2.6} fill={color} />
                  </svg>
                  {w >= 28 ? (
                    <span className="clip-tl-action-label" style={{ maxWidth: Math.max(0, w - 8) }}>
                      {kind === 'base' ? '基础' : '姿态'}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        );
      })}
      {geo.keys.map((x, index) => {
        const keyT = keyTimes[index];
        if (keyT === undefined) return null;
        const keyOn = selected && selectedKey !== null && Math.abs(keyT - selectedKey) <= 1e-6;
        return (
          <span
            className={keyOn ? 'clip-tl-key on' : 'clip-tl-key'}
            key={`${keyT}`}
            data-drag="key"
            data-key-t={keyT}
            data-key-selected={keyOn ? '1' : '0'}
            style={{ left: x }}
            title={`关键帧 ${Number(keyT.toFixed(2))}s（相对出生）`}
          />
        );
      })}
      <span className="clip-tl-edge left" data-drag="left" title="出生时刻" />
      <span className="clip-tl-edge right" data-drag="right" title="存在时长" />
    </div>
  );
}