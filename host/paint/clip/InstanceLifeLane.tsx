// 一条实例存在行：外层是存在容器（宽度 = 存在时长 × px/s，严格所见即所得），
// 左端渐入 `-->|`、右端渐出 `|-->`、内部每条动作段 `o---o`（圆点圆心落在区间边界，不占宽）。
// 容器可整体拖（连同内部动作一起平移），左右缘可拖（改寿命并裁内部动作）；
// 动作段只在容器内左右拖 / 改时长，想更长先拉长容器右缘。
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { BehaviorPatch } from '../../app/patch.ts';
import { actionLabel } from '../../app/add-block.ts';
import { fadeDurOf } from '../../../contract/life.ts';
import round4 from '../../../runtime/round.ts';
import { LIFE_ACTION_H, LIFE_STACK_PAD, LIFE_SUB_H } from './instance-rows.ts';
import type { InstanceRow, TimelinePreview } from './instance-rows.ts';

const MIN_LIFE = 0.01;

const COLOR: Readonly<Record<string, string>> = {
  move: '#6aa9ff',
  morph: '#c39bff',
  type: '#6fd18b',
  emphasize: '#f0b85a',
  derive: '#7cd6d0',
  point: '#e58fb1',
};

const colorOf = (action: string): string => {
  if (action.startsWith('pose:')) return '#d7a1ff';
  return COLOR[action] ?? '#9fb3c8';
};

interface DragState {
  readonly mode: 'move' | 'left' | 'right' | 'action' | 'action-edge';
  readonly bid: string;
}

interface Props {
  readonly row: InstanceRow;
  readonly pxPerSec: number;
  readonly selectedBid: string | null;
  readonly onSelect: (bid: string) => void;
  readonly onPreview: (preview: TimelinePreview | null) => void;
  readonly onCommit: (bid: string, patch: BehaviorPatch, preview: TimelinePreview) => void;
}

function EnterFade({ width, height }: { readonly width: number; readonly height: number }) {
  if (!(width > 0)) return null;
  const y = height / 2;
  const tip = Math.max(1, width - 1);
  return (
    <svg className="life-fade life-fade-enter" data-testid="life-enter" width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
      <rect x={0} y={0} width={width} height={height} fill="rgba(96, 176, 224, 0.10)" />
      <line x1={1} y1={y} x2={tip} y2={y} stroke="#8fd3f4" strokeWidth={1.2} />
      {width >= 6 ? <polygon points={`${tip},${y} ${Math.max(1, tip - 4)},${y - 2.6} ${Math.max(1, tip - 4)},${y + 2.6}`} fill="#8fd3f4" /> : null}
      <line x1={Math.max(0.5, width - 0.5)} y1={Math.max(1, y - 5)} x2={Math.max(0.5, width - 0.5)} y2={Math.min(height - 1, y + 5)} stroke="#8fd3f4" strokeWidth={1.2} />
    </svg>
  );
}

function ExitFade({ width, height }: { readonly width: number; readonly height: number }) {
  if (!(width > 0)) return null;
  const y = height / 2;
  const tip = Math.max(1, width - 1);
  return (
    <svg className="life-fade life-fade-exit" data-testid="life-exit" width={width} height={height} style={{ position: 'absolute', right: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
      <rect x={0} y={0} width={width} height={height} fill="rgba(240, 170, 100, 0.10)" />
      <line x1={0.5} y1={Math.max(1, y - 5)} x2={0.5} y2={Math.min(height - 1, y + 5)} stroke="#f0b27a" strokeWidth={1.2} />
      <line x1={1} y1={y} x2={tip} y2={y} stroke="#f0b27a" strokeWidth={1.2} />
      {width >= 6 ? <polygon points={`${tip},${y} ${Math.max(1, tip - 4)},${y - 2.6} ${Math.max(1, tip - 4)},${y + 2.6}`} fill="#f0b27a" /> : null}
    </svg>
  );
}

export function InstanceLifeLane({ row, pxPerSec, selectedBid, onSelect, onPreview, onCommit }: Props) {
  const begin = (event: ReactPointerEvent<HTMLElement>, mode: DragState['mode'], bid: string): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const baseStart = row.start;
    const baseEnd = row.end;
    const behavior = mode === 'action' || mode === 'action-edge'
      ? row.actions.find((item) => item.behavior.bid === bid)?.behavior
      : row.anchor;
    if (behavior === undefined || behavior === null) return;
    const baseAt = behavior.at;
    const baseDur = behavior.dur;
    const preview: TimelinePreview =
      mode === 'move' || mode === 'left' || mode === 'right'
        ? { kind: 'life', id: row.id, anchorBid: bid, start: baseStart, end: baseEnd, shift: mode === 'move' }
        : { kind: 'action', bid, at: baseAt, dur: baseDur };
    let last: TimelinePreview | null = null;
    let changed = false;

    const onMove = (ev: globalThis.PointerEvent): void => {
      const dx = (ev.clientX - startX) / pxPerSec;
      if (mode === 'move') {
        let delta = round4(dx);
        if (baseStart + delta < 0) delta = -baseStart;
        const start = round4(baseStart + delta);
        const end = round4(baseEnd + delta);
        last = { kind: 'life', id: row.id, anchorBid: bid, start, end, shift: true };
        changed = Math.abs(delta) > 0.0001;
      } else if (mode === 'left') {
        const start = round4(Math.min(baseEnd - MIN_LIFE, Math.max(0, baseStart + dx)));
        last = { kind: 'life', id: row.id, anchorBid: bid, start, end: baseEnd, shift: false };
        changed = Math.abs(start - baseStart) > 0.0001;
      } else if (mode === 'right') {
        const end = round4(Math.max(baseStart + MIN_LIFE, baseEnd + dx));
        last = { kind: 'life', id: row.id, anchorBid: bid, start: baseStart, end, shift: false };
        changed = Math.abs(end - baseEnd) > 0.0001;
      } else if (mode === 'action') {
        const latest = Math.max(row.start, row.end - baseDur);
        const at = round4(Math.min(latest, Math.max(row.start, baseAt + dx)));
        last = { kind: 'action', bid, at };
        changed = Math.abs(at - baseAt) > 0.0001;
      } else {
        const room = Math.max(MIN_LIFE, row.end - baseAt);
        const dur = round4(Math.min(room, Math.max(MIN_LIFE, baseDur + dx)));
        last = { kind: 'action', bid, dur };
        changed = Math.abs(dur - baseDur) > 0.0001;
      }
      onPreview(last);
    };
    const finish = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (!changed || last === null) {
        onPreview(null);
        return;
      }
      // 预览交给父层保留到写盘快照追上（否则松手会先闪回旧位置再跳新位置）。
      if (last.kind === 'life') {
        if (mode === 'move') {
          onCommit(bid, { at: last.start, shiftChildren: true }, last);
        } else if (mode === 'left') {
          onCommit(bid, { at: last.start, dur: round4(last.end - last.start) }, last);
        } else {
          onCommit(bid, { dur: round4(last.end - last.start) }, last);
        }
        return;
      }
      onCommit(bid, last.at !== undefined ? { at: last.at } : { dur: last.dur ?? baseDur }, last);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const anchor = row.anchor;
  const left = row.start * pxPerSec;
  const width = row.duration * pxPerSec;
  const height = row.height;
  const stackHeight = row.subRows === 0 ? 0 : row.subRows * LIFE_ACTION_H + (row.subRows - 1) * 2;
  const stackTop = (height - stackHeight) / 2;
  const enterW = fadeDurOf(row.enter, row.duration) * pxPerSec;
  const exitW = fadeDurOf(row.exit, row.duration) * pxPerSec;
  const proto = anchor !== null && typeof anchor.params.proto === 'string' ? anchor.params.proto : '';
  const anchorSelected = anchor !== null && selectedBid === anchor.bid;
  const childSelected = row.actions.some((item) => item.behavior.bid === selectedBid);
  const boxStyle: CSSProperties = {
    position: 'absolute',
    left,
    top: 0,
    width: Math.max(0, width),
    height,
    boxSizing: 'border-box',
    pointerEvents: anchor === null ? 'none' : 'auto',
  };
  return (
    <div className="instance-lane" data-testid={`instance-lane-${row.id}`} data-instance={row.id} style={{ position: 'relative', height }}>
      <div
        className="existence-block"
        data-testid={`existence-${row.id}`}
        data-bid={anchor?.bid}
        data-selected={anchorSelected ? '1' : childSelected ? 'child' : undefined}
        data-duration={row.duration}
        data-start={row.start}
        title={
          anchor === null
            ? `${row.id}：本段 carry 承接（无存在块，整段在场）`
            : `${row.id}${proto === '' ? '' : ` · ${proto}`}：存在 ${Number(row.start.toFixed(2))}s → ${Number(row.end.toFixed(2))}s（${Number(row.duration.toFixed(2))}s）` +
              `${row.enter ? ` · 渐入 ${row.enter.dur}s` : ''}${row.exit ? ` · 渐出 ${row.exit.dur}s` : ''}`
        }
        style={boxStyle}
        onPointerDown={(event) => {
          if (anchor !== null) onSelect(anchor.bid);
          begin(event, 'move', anchor?.bid ?? '');
        }}
      >
        {anchor === null ? null : <span className="life-name">{row.id}{proto === '' ? '' : ` · ${proto}`}</span>}
        <EnterFade width={enterW} height={height} />
        <ExitFade width={exitW} height={height} />
        {row.actions.map(({ behavior, row: subRow }) => {
          const color = colorOf(behavior.action);
          const w = behavior.dur * pxPerSec;
          const leftPx = (behavior.at - row.start) * pxPerSec;
          const top = stackTop + subRow * LIFE_SUB_H;
          const selected = selectedBid === behavior.bid;
          return (
            <div
              key={behavior.bid}
              className="life-action"
              data-testid={`action-${behavior.bid}`}
              data-bid={behavior.bid}
              data-action={behavior.action}
              data-selected={selected ? '1' : '0'}
              title={`${actionLabel(behavior.action)} · ${Number(behavior.at.toFixed(2))}s → ${Number((behavior.at + behavior.dur).toFixed(2))}s（${Number(behavior.dur.toFixed(2))}s）`}
              style={{ position: 'absolute', left: leftPx, top, width: Math.max(0, w), height: LIFE_ACTION_H, color, cursor: 'grab' }}
              onPointerDown={(event) => {
                onSelect(behavior.bid);
                begin(event, 'action', behavior.bid);
              }}
            >
              <svg width={Math.max(0, w)} height={LIFE_ACTION_H} style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
                <line x1={0} y1={6} x2={Math.max(0, w)} y2={6} stroke={color} strokeWidth={selected ? 2.4 : 1.8} />
                <circle cx={0} cy={6} r={2.6} fill={color} />
                <circle cx={Math.max(0, w)} cy={6} r={2.6} fill={color} />
              </svg>
              {w >= 28 ? (
                <span className="life-action-label" style={{ maxWidth: Math.max(0, w - 8) }}>
                  {actionLabel(behavior.action)}
                </span>
              ) : null}
              <span
                className="life-action-edge"
                data-testid={`edge-${behavior.bid}`}
                title="拖动改动作时长（不超出存在区间）"
                onPointerDown={(event) => {
                  onSelect(behavior.bid);
                  begin(event, 'action-edge', behavior.bid);
                }}
              />
            </div>
          );
        })}
        {anchor === null ? null : (
          <>
            <span className="life-edge left" data-testid={`life-left-${row.id}`} title="拖动改出生时刻（裁存在左缘）" onPointerDown={(event) => { onSelect(anchor.bid); begin(event, 'left', anchor.bid); }} />
            <span className="life-edge right" data-testid={`life-right-${row.id}`} title="拖动改存在时长（裁存在右缘）" onPointerDown={(event) => { onSelect(anchor.bid); begin(event, 'right', anchor.bid); }} />
          </>
        )}
      </div>
    </div>
  );
}