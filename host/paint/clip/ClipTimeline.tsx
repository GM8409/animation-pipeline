// 剪辑区底栏 · 时间轴（刻度尺 → 全片段主轨 → 每实例一条存在行 → 播放头）。
//
// 2026-12-18 语义重构：时间轴上的一块 = 实例的一段**存在**（`appear` 的 at/dur 就是寿命），
// 渐入 `-->|` 贴左端、渐出 `|-->` 贴右端、动作段 `o---o` 落在存在区间内部。
// 几何严格所见即所得：宽度 = 时长 × pxPerSec，没有任何"最短显示宽度"垫宽。
// 位置在底栏（不盖画布，画布自己缩到它上面）；外壳仍用 DockFrame，高度可拖（顶边 grip）。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Secs } from '../../../contract/types.ts';
import { sceneStore } from '../../scene-store.ts';
import { useSnap } from '../../store/useSnap.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { Scale } from '../../components/widgets/Scale.tsx';
import { localOfPointer } from '../../components/widgets/scrub.ts';
import { useEditClip } from '../../app/hooks/useEditClip.ts';
import type { WriteOptions } from '../../app/hooks/write-through.ts';
import type { BehaviorPatch } from '../../app/patch.ts';
import { timelineStore } from '../../app/state.ts';
import { dispatchSession } from '../../app/commands.ts';
import { onLiveT } from '../../app/live-t.ts';
import { MIN_CLIP } from '../../app/patch-duration.ts';
import {
  resizedSpansOf,
  spansOf,
  stepFor,
  trackHandlers,
  trackWidth,
  useTimelineWheel,
  useTrackFollow,
  useTrackScale,
  zoomed,
} from './timeline-model.ts';
import type { ClipSpan } from './timeline-model.ts';
import { rowsOf, withLifePreview } from './instance-rows.ts';
import type { TimelinePreview } from './instance-rows.ts';
import { InstanceLifeLane } from './InstanceLifeLane.tsx';

const DEFAULT_H = 200;
const MIN_H = 120;
const MAX_H = 520;
/** 相邻片段之间的可见缝隙（px）：1px 细缝表示两段断开，不画任何拖拽手柄。 */
const CLIP_GAP = 1;

const label = (duration: number): string => `${Number(duration.toFixed(2))}s`;

interface PendingPreview {
  readonly bid: string;
  readonly at?: number;
  readonly dur?: number;
}

function PlayHead({ at, pxPerSec, duration, onSeek }: {
  readonly at: number;
  readonly pxPerSec: number;
  readonly duration: number;
  readonly onSeek?: (globalTime: number) => void;
}) {
  const headRef = useRef<HTMLDivElement | null>(null);
  // 播放中每帧只改 DOM 的 left（`live-t` 旁路）：不走 store，不然整棵树 60 帧/秒重渲染。
  useEffect(() => onLiveT((live) => {
    const el = headRef.current;
    if (el === null) return;
    el.style.left = `${live * pxPerSec}px`;
    el.dataset.at = String(live);
  }), [pxPerSec]);
  // 播放头本身可抓：选块后播放头正好压在块的左缘上，没有这层热区时按住红线会点到下面的块。
  const seekAt = (clientX: number): void => {
    const track = headRef.current?.parentElement;
    if (track == null || onSeek === undefined) return;
    onSeek(localOfPointer(clientX, track.getBoundingClientRect().left, pxPerSec, duration));
  };
  const startScrub = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    seekAt(event.clientX);
    const move = (ev: globalThis.PointerEvent): void => seekAt(ev.clientX);
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return (
    <div
      ref={headRef}
      data-testid="playhead"
      data-at={at}
      style={{ position: 'absolute', left: at * pxPerSec, top: 0, bottom: 0, width: 1, background: 'var(--danger)', pointerEvents: 'none' }}
    >
      <span className="playhead-knob" style={{ position: 'absolute', top: 2, left: -5, width: 10, height: 14, borderRadius: 3, background: '#f6f8fa' }} />
      <span
        className="playhead-hit"
        data-testid="playhead-hit"
        title="拖动播放头"
        style={{ position: 'absolute', left: -5, top: 0, bottom: 0, width: 11, pointerEvents: 'auto', cursor: 'ew-resize' }}
        onPointerDown={startScrub}
      />
    </div>
  );
}

function TimelineDock({ clip, instanceId, beats, selectedBid, onSelectBid, onEdit, time, onSeek, spans, onPickSpan, onResizeClip }: {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly beats: readonly { at: Secs; intent?: string }[];
  readonly selectedBid: string | null;
  readonly onSelectBid: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch, options?: WriteOptions) => void;
  readonly time: number;
  readonly onSeek: (globalTime: number) => void;
  readonly spans: readonly ClipSpan[];
  readonly onPickSpan: (span: ClipSpan) => void;
  readonly onResizeClip?: (id: string, duration: number) => void | Promise<void>;
}) {
  const [preview, setPreview] = useState<TimelinePreview | null>(null);
  const [wheelZoom, setWheelZoom] = useState(false);
  const pendingPreview = useRef<PendingPreview | null>(null);
  const scrubbing = useRef(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [resize, setResize] = useState<{ readonly id: string; readonly duration: number } | null>(null);

  // 写盘成功、clip 快照追上来之后才撤掉预览：否则松手瞬间会先弹回旧位置再跳新位置（闪回）。
  useEffect(() => {
    const pending = pendingPreview.current;
    if (pending === null || clip === null) return;
    const behavior = clip.behaviors.find((item) => item.bid === pending.bid);
    if (behavior === undefined) return;
    const atOk = pending.at === undefined || Math.abs(behavior.at - pending.at) < 0.001;
    const durOk = pending.dur === undefined || Math.abs(behavior.dur - pending.dur) < 0.001;
    if (!atOk || !durOk) return;
    pendingPreview.current = null;
    setPreview(null);
  }, [clip]);
  const shownSpans = resize === null ? spans : resizedSpansOf(spans, resize.id, resize.duration);
  const lastSpan = shownSpans[shownSpans.length - 1];
  const totalDuration = lastSpan === undefined ? (clip?.duration ?? 0) : lastSpan.start + lastSpan.duration;
  const { boxRef, fitPx, viewportWidth } = useTrackScale<HTMLDivElement>(totalDuration);
  useEffect(() => {
    if (zoom === null && fitPx !== null) setZoom(fitPx);
  }, [zoom, fitPx]);
  const px = zoom ?? fitPx ?? 120;
  const onWheelZoom = useCallback((dir: 1 | -1, clientX: number) => {
    const box = boxRef.current;
    const base = zoom ?? fitPx ?? 120;
    const next = zoomed(base, dir);
    if (next === base) return;
    if (box !== null) {
      const rect = box.getBoundingClientRect();
      const viewX = Math.max(0, clientX - rect.left - 8);
      const contentX = box.scrollLeft + viewX;
      setZoom(next);
      requestAnimationFrame(() => {
        box.scrollLeft = Math.max(0, contentX * (next / base) - viewX);
      });
    } else {
      setZoom(next);
    }
  }, [boxRef, fitPx, zoom]);
  useTimelineWheel(boxRef, onWheelZoom, true, wheelZoom);
  const trackW = Math.max(viewportWidth, trackWidth(totalDuration, px) + 84);
  const rulerDuration = px > 0 ? Math.max(totalDuration, (trackW - 16) / px) : totalDuration;
  const currentSpan = clip === null ? undefined : shownSpans.find((span) => span.id === clip.id);
  const currentStart = currentSpan?.start ?? 0;
  const currentDuration = currentSpan?.duration ?? clip?.duration ?? 0;
  const clampedTime = Math.min(Math.max(time, 0), Math.max(0, totalDuration));
  useTrackFollow({ boxRef, localX: clampedTime * px });
  if (clip === null) return <Empty>还没有读到段。</Empty>;

  const baseRows = rowsOf(clip);
  const rows = withLifePreview(baseRows, preview);
  const emptyHint = '当前片段还没有实例存在块。';
  const blockGeoms = shownSpans.map((span, index) => {
    const gap = index < shownSpans.length - 1 ? CLIP_GAP : 0;
    return { left: span.start * px, width: Math.max(2, span.duration * px - gap) };
  });

  const commitLaneEdit = (bid: string, patch: BehaviorPatch, last: TimelinePreview): void => {
    pendingPreview.current = { bid, at: patch.at, dur: patch.dur };
    setPreview(last);
    onEdit(clip.id, bid, patch, {
      quiet: true,
      onDone: (ok) => {
        if (ok) return;
        pendingPreview.current = null;
        setPreview(null);
      },
    });
  };

  const startResize = (event: ReactPointerEvent<HTMLElement>, left: ClipSpan): void => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const orig = left.duration;
    const pxPerSec = px;
    let next = orig;
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    const move = (ev: globalThis.PointerEvent): void => {
      const delta = (ev.clientX - startX) / pxPerSec;
      next = Math.max(MIN_CLIP, Math.round((orig + delta) * 100) / 100);
      setResize({ id: left.id, duration: next });
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.style.cursor = prevCursor;
      if (Math.abs(next - orig) < 0.005) {
        setResize(null);
        return;
      }
      setResize({ id: left.id, duration: next });
      void Promise.resolve(onResizeClip?.(left.id, next))
        .catch(() => undefined)
        .finally(() => setResize(null));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div data-testid="timeline-dock" data-instance={instanceId ?? ''}>
      <div className="timeline-head-row">
        <p
          data-testid="timeline-hint"
          className="note"
          title="滚轮滚动（Shift+滚轮横滑）· 点右侧按钮切换滚轮缩放 · 拖存在块整体挪寿命 / 拖左右缘改存在区间 · 容器内拖动作 / 拖右缘改动作时长 · 拖片段尾部调时长 · 拖播放头 / 点空白跳播放头"
        >
          {wheelZoom ? '滚轮缩放时间跨度（Shift+滚轮横滑）' : '滚轮滚动时间轴（Shift+滚轮横滑）'}
          {' · '}拖存在块整体挪 / 拖左右缘改寿命 · 容器内拖动作段 · 拖片段尾部调时长 · 拖播放头 / 点空白跳播放头
        </p>
        <button
          type="button"
          className={`timeline-wheel-toggle${wheelZoom ? ' on' : ''}`}
          data-testid="timeline-wheel-toggle"
          data-on={wheelZoom ? '1' : '0'}
          aria-pressed={wheelZoom}
          title={wheelZoom ? '当前：滚轮缩放时间轴（点击切回滚动）' : '当前：滚轮滚动时间轴（点击固定为缩放）'}
          onClick={() => setWheelZoom((value) => !value)}
        >
          {wheelZoom ? '滚轮：缩放' : '滚轮：滚动'}
        </button>
      </div>
      <div className="timeline-viewport">
        <div ref={boxRef} data-testid="timeline-scroll" style={{ overflowX: 'auto', overflowY: 'auto' }}>
          <div
            data-testid="timeline-track"
            data-px={px}
            data-total={Number(totalDuration.toFixed(2))}
            data-clip-start={currentStart}
            style={{ position: 'relative', touchAction: 'none', cursor: 'crosshair', width: trackW }}
            {...trackHandlers({ clip, pxPerSec: px, scrubbing, onSeek, duration: totalDuration })}
          >
            <div data-testid="timeline-scale" style={{ position: 'relative' }}>
              <Scale duration={rulerDuration} step={stepFor(px)} pxPerSec={px} beats={beats} />
            </div>
            <div
              className="clip-lane"
              data-testid="clip-lane"
              data-count={shownSpans.length}
              style={{ position: 'relative', width: totalDuration * px }}
            >
              {shownSpans.map((span, index) => {
                const geom = blockGeoms[index]!;
                return (
                  <button
                    key={span.id}
                    type="button"
                    className={span.id === clip.id ? 'clip-block on' : 'clip-block'}
                    data-testid={`clip-chip-${span.id}`}
                    data-current={span.id === clip.id ? '1' : '0'}
                    data-on={span.id === clip.id ? '1' : undefined}
                    style={{ left: geom.left, width: geom.width }}
                    title={`${span.id}：${span.start.toFixed(2)}s 起，长 ${label(span.duration)}`}
                    onClick={() => onPickSpan(span)}
                  >
                    {span.id} <span className="muted">{label(span.duration)}</span>
                  </button>
                );
              })}
              {shownSpans.map((span) => (
                <div
                  key={`tail-${span.id}`}
                  className="clip-tail"
                  data-testid={`clip-tail-${span.id}`}
                  title={`拖动调整「${span.id}」时长，后面的段顺延`}
                  style={{ left: span.start * px + span.duration * px }}
                  onPointerDown={(event) => startResize(event, span)}
                />
              ))}
            </div>
            <div className="behavior-lanes instance-life-lanes" data-testid="behavior-lanes" data-count={rows.length}>
              {rows.map((row, laneIndex) => (
                <div
                  key={row.id}
                  className="behavior-lane instance-row"
                  data-testid={`behavior-lane-${laneIndex}`}
                  data-instance={row.id}
                  data-count={row.actions.length}
                  style={{
                    position: 'relative',
                    marginLeft: currentStart * px,
                    width: Math.max(1, currentDuration * px),
                    height: row.height,
                  }}
                >
                  <InstanceLifeLane
                    row={row}
                    pxPerSec={px}
                    selectedBid={selectedBid}
                    onSelect={(bid) => onSelectBid(bid)}
                    onPreview={setPreview}
                    onCommit={commitLaneEdit}
                  />
                </div>
              ))}
            </div>
            <PlayHead at={clampedTime} pxPerSec={px} duration={totalDuration} onSeek={onSeek} />
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="timeline-empty" data-testid="timeline-empty">
            {emptyHint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TimelineGrip({ size, onResize }: { readonly size: number; readonly onResize: (next: number) => void }) {
  const start = useRef({ y: 0, size });
  return (
    <div
      data-testid="timeline-grip"
      title="拖动改时间轴高度"
      onPointerDown={(event) => {
        event.preventDefault();
        start.current = { y: event.clientY, size };
        const move = (ev: PointerEvent): void => {
          const delta = start.current.y - ev.clientY;
          onResize(Math.min(MAX_H, Math.max(MIN_H, start.current.size + delta)));
        };
        const up = (): void => {
          removeEventListener('pointermove', move);
          removeEventListener('pointerup', up);
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
      }}
      style={{ position: 'absolute', zIndex: 10, cursor: 'ns-resize', left: 0, right: 0, top: 0, height: 6 }}
    />
  );
}

export interface ClipTimelineProps {
  readonly height?: number;
  readonly onHeight?: (next: number) => void;
  readonly clipId?: string | null;
  readonly onPickClip?: (id: string) => void;
  readonly instanceId?: string | null;
}

/** 剪辑区底栏：刻度尺 + 全片段轨 + 每实例一条存在行 + 播放头，数据直接读 sceneStore。 */
export function ClipTimeline({ height = DEFAULT_H, onHeight, clipId, onPickClip, instanceId = null }: ClipTimelineProps) {
  const scene = useSnap(sceneStore, (snapshot) => snapshot.scene);
  const clips = scene?.clips ?? [];
  const beats = scene?.project.beats?.beats ?? [];
  const spans = spansOf(clips);
  const [pickedClipId, setPickedClipId] = useState<string | null>(null);
  const chosen = clipId ?? pickedClipId;
  const clip = clips.find((item) => item.id === chosen) ?? clips[0] ?? null;
  const lastSpan = spans[spans.length - 1];
  const totalDuration = lastSpan === undefined ? 0 : lastSpan.start + lastSpan.duration;
  const time = useSnap(timelineStore, (snapshot) => snapshot.t);
  const bid = useSnap(timelineStore, (snapshot) => snapshot.bid);
  const edits = useEditClip();
  const currentStart = spans.find((span) => span.id === clip?.id)?.start ?? 0;

  // 选块：同时选中所属实例（画布选中框跟上）+ 播放头固定到块的开始端。
  const selectBehavior = (next: string | null): void => {
    if (next === null || clip === null) {
      dispatchSession({ k: 'select.bid', bid: next });
      return;
    }
    const behavior = clip.behaviors.find((item) => item.bid === next);
    if (behavior === undefined) {
      dispatchSession({ k: 'select.bid', bid: next });
      return;
    }
    dispatchSession({ k: 'select', id: behavior.id });
    dispatchSession({ k: 'select.bid', bid: next });
    dispatchSession({ k: 'seek', t: currentStart + behavior.at });
  };

  useEffect(() => {
    if (time <= totalDuration) return;
    dispatchSession({ k: 'seek', t: totalDuration });
  }, [time, totalDuration]);

  const manualHeight = useRef(false);
  const onManualHeight = (next: number): void => {
    manualHeight.current = true;
    onHeight?.(next);
  };
  const rows = clip === null ? [] : rowsOf(clip);
  // 行高严格等于存在容器高（26px 起），与轨道 26px 横线对齐；自动高度 = 轨道固定区 129 + 行高总和 + 横向滚动条 10。
  const lanesHeight = rows.reduce((sum, row) => sum + row.height, 0);
  useEffect(() => {
    if (onHeight === undefined || clip === null || manualHeight.current) return;
    const need = Math.min(440, Math.max(DEFAULT_H, 139 + lanesHeight));
    if (Math.abs(need - height) > 2) onHeight(need);
  }, [clip, lanesHeight, height, onHeight]);

  const seek = useCallback((next: number) => {
    dispatchSession({ k: 'seek', t: next });
  }, []);

  const pickSpan = (span: ClipSpan): void => {
    if (onPickClip !== undefined) onPickClip(span.id);
    else setPickedClipId(span.id);
    dispatchSession({ k: 'seek', t: span.start });
    dispatchSession({ k: 'select.bid', bid: null });
  };

  const wrapperStyle: CSSProperties = { height };
  return (
    <div className="clip-timeline" data-testid="clip-timeline" style={wrapperStyle}>
      {onHeight === undefined ? null : <TimelineGrip size={height} onResize={onManualHeight} />}
      <DockFrame id="timeline" title="时间轴" page="paint">
        <TimelineDock
          clip={clip}
          instanceId={instanceId}
          beats={beats}
          selectedBid={bid}
          onSelectBid={selectBehavior}
          onEdit={(clipId, blockId, patch, options) => edits.edit(clipId, blockId, patch, options)}
          time={time}
          onSeek={seek}
          spans={spans}
          onPickSpan={pickSpan}
          onResizeClip={(id, duration) => edits.setDuration(id, duration)}
        />
      </DockFrame>
    </div>
  );
}