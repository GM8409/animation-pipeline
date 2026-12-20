// 主轴全局时间轨上的项目级节拍轨：整部片一条，单位全片秒；横坐标按线性时间 `t × pps` 映射。
// 交互：点空白定位播放头；双击空白在指针处加拍点；点拍点选中并定位；拖拍点改时间（吸附 clip 边界 / 转场结束点）。
import { useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { Project } from '../../../contract/schema/project.ts';
import { beatBoundaryTargets, beatLoopRanges, beatRound, snapTimeToBeat } from '../../../runtime/beat.ts';
import { KEY_SNAP_PX } from '../../clip/clip-drag.ts';
import { clamp } from '../../clip/clip-scale.ts';
import { patchProjectAddBeat, patchProjectMoveBeat } from '../../clip/beat-ops.ts';

export interface BeatLaneBlock {
  readonly start: number;
  readonly duration: number;
  readonly transitionDur?: number;
}

export interface BeatLaneProps {
  readonly project: Project;
  readonly blocks: readonly BeatLaneBlock[];
  readonly total: number;
  readonly pps: number;
  readonly selectedBeatAt: number | null;
  readonly onSelectBeat: (at: number | null) => void;
  readonly onSeek: (filmT: number) => void;
  readonly onPreviewProject: (next: Project | null) => void;
  readonly onCommitProject: (next: Project, note: string) => Promise<string>;
  readonly className?: string;
  /** 叠在时间轨刻度行里（不单独成轨）：空白点击 / 双击由刻度行处理，只留拍点标记与拖点。 */
  readonly overlay?: boolean;
}

const EPS = 1e-4;

function timeAtX(element: HTMLElement, clientX: number, total: number, pps: number): number {
  const rect = element.getBoundingClientRect();
  const x = clientX - rect.left;
  return beatRound(clamp(pps > 0 ? x / pps : 0, 0, total));
}

function xOfTime(t: number, pps: number): number {
  return t * pps;
}

export function BeatLane({
  project,
  blocks,
  total,
  pps,
  selectedBeatAt,
  onSelectBeat,
  onSeek,
  onPreviewProject,
  onCommitProject,
  className,
  overlay = false,
}: BeatLaneProps) {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const beats = project.beats?.beats ?? [];
  const boundaries = beatBoundaryTargets(blocks);
  const effectiveAt = (at: number): number => (dragAt !== null && Math.abs(dragAt - at) <= EPS ? dragAt : at);
  const beatTimes = beats.map((beat) => effectiveAt(beat.at)).sort((a, b) => a - b);
  const loopBeatTimes = beats.filter((beat) => beat.loop === true).map((beat) => effectiveAt(beat.at));
  const clipEnds = blocks.map((block) => block.start + block.duration);
  const loopRanges = beatLoopRanges(total, beatTimes, loopBeatTimes, clipEnds);

  const commit = (make: () => Project, note: string, onDone?: () => void): void => {
    let next: Project;
    try {
      next = make();
    } catch (error) {
      setHint(error instanceof Error ? error.message : String(error));
      return;
    }
    setHint(null);
    void onCommitProject(next, note)
      .then(() => {
        onDone?.();
        setHint(null);
      })
      .catch((error: unknown) => {
        setHint(error instanceof Error ? error.message : String(error));
      });
  };

  const onLanePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || laneRef.current === null) return;
    const time = timeAtX(laneRef.current, event.clientX, total, pps);
    onSelectBeat(null);
    onSeek(time);
  };

  const onLaneDoubleClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (laneRef.current === null || blocks.length === 0) return;
    event.preventDefault();
    const time = timeAtX(laneRef.current, event.clientX, total, pps);
    commit(
      () => patchProjectAddBeat(project, time, total),
      `添加拍点 ${time.toFixed(3)}s`,
      () => onSelectBeat(beatRound(time)),
    );
  };

  const onBeatPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, at: number): void => {
    if (event.button !== 0) return;
    // 命中判定只认橙色菱形本身：在菱形包围盒四角 / 上方刻度区按下不抢拍点，让事件落回刻度尺去 seek。
    const dot = event.currentTarget.querySelector<HTMLElement>('.clip-axis-beat-dot');
    if (dot !== null) {
      const rect = dot.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const halfDiag = Math.max(rect.width, rect.height) / 2;
      const dx = Math.abs(event.clientX - cx);
      const dy = Math.abs(event.clientY - cy);
      if (dx + dy > halfDiag + 0.75) return;
    }
    event.preventDefault();
    event.stopPropagation();
    onSelectBeat(at);
    onSeek(at);
    const lane = laneRef.current;
    if (lane === null) return;
    const startProject = project;
    const fromAt = at;
    let lastProject = startProject;
    let currentAt = fromAt;
    let moved = false;

    const cleanup = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      setDragAt(null);
    };
    const finish = (keep: boolean): void => {
      cleanup();
      if (!keep || !moved || lastProject === startProject) {
        onPreviewProject(null);
        setDragAt(null);
        return;
      }
      setDragAt(null);
      void onCommitProject(lastProject, `移动拍点到 ${beatRound(currentAt).toFixed(3)}s`)
        .then(() => {
          onSelectBeat(beatRound(currentAt));
          setHint(null);
        })
        .catch((error: unknown) => {
          onPreviewProject(null);
          setHint(error instanceof Error ? error.message : String(error));
        });
    };
    const onMove = (moveEvent: PointerEvent): void => {
      const raw = timeAtX(lane, moveEvent.clientX, total, pps);
      // 缩到全片适配时 pps 很小，6px 对应的秒数会很大；给吸附容差封顶，避免拖动像被吸住。
      const tolerance = Math.min(KEY_SNAP_PX / Math.max(pps, 1e-6), 0.5);
      const snapped = boundaries.length > 0 ? snapTimeToBeat(raw, boundaries, tolerance) : null;
      let nextAt = beatRound(snapped ?? raw);
      if (Math.abs(nextAt - fromAt) <= EPS) nextAt = fromAt;
      let next: Project;
      try {
        next = patchProjectMoveBeat(startProject, fromAt, nextAt, total);
      } catch (error) {
        setHint(error instanceof Error ? error.message : String(error));
        return;
      }
      if (next === startProject) {
        lastProject = startProject;
        currentAt = fromAt;
        moved = false;
        setDragAt(fromAt);
        onPreviewProject(startProject);
        return;
      }
      moved = true;
      currentAt = nextAt;
      lastProject = next;
      setHint(null);
      setDragAt(nextAt);
      onPreviewProject(next);
    };
    const onUp = (): void => finish(true);
    const onCancel = (): void => finish(false);
    const onKey = (keyEvent: KeyboardEvent): void => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      finish(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  };

  const rootClass = ['clip-axis-beats', overlay ? 'clip-gtl-beats-overlay' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <div
      ref={laneRef}
      className={rootClass}
      data-testid="clip-beat-lane"
      data-overlay={overlay ? '1' : undefined}
      title={
        overlay
          ? '拍点（叠在时间刻度上）：点拍点选中定位，选中后按 Delete / Backspace 删除；拖拍点改时间（吸附片段边界 / 转场结束点）'
          : '节拍轨：双击空白添加拍点；拖拍点改时间（吸附片段边界 / 转场结束点）；点拍点选中定位，Delete / Backspace 删除'
      }
      onPointerDown={overlay ? undefined : onLanePointerDown}
      onDoubleClick={overlay ? undefined : onLaneDoubleClick}
    >
      {!overlay && beats.length === 0 ? <span className="clip-axis-beat-empty">节拍轨 · 双击空白添加拍点</span> : null}
      {loopRanges.map((range) => (
        <span
          key={`loop-range-${range.start}-${range.end}`}
          className="clip-axis-loop-range"
          data-testid="clip-axis-loop-range"
          data-start={range.start}
          data-end={range.end}
          style={{
            left: xOfTime(range.start, pps),
            width: Math.max(0, xOfTime(range.end, pps) - xOfTime(range.start, pps)),
          }}
          title={`循环区间 ${range.start.toFixed(3)}–${range.end.toFixed(3)}s（普通播放在此区间循环；逐拍播放可正常跳出）`}
        />
      ))}
      {beats.map((beat) => {
        const at = effectiveAt(beat.at);
        const x = xOfTime(at, pps);
        const isLoop = beat.loop === true;
        const selected =
          dragAt !== null ? Math.abs(dragAt - beat.at) <= EPS : selectedBeatAt !== null && Math.abs(selectedBeatAt - beat.at) <= EPS;
        return (
          <button
            key={`beat-${beat.at}`}
            type="button"
            className="clip-axis-beat"
            data-testid="clip-beat-marker"
            data-at={at}
            data-loop={isLoop ? '1' : undefined}
            data-selected={selected ? '1' : undefined}
            style={{ left: x }}
            title={`${isLoop ? '循环拍点' : '拍点'} ${at.toFixed(3)}s（拖动改时间${isLoop ? '；普通播放会从这里循环到同片段下一拍 / 片尾' : ''}）`}
            onPointerDown={(event) => onBeatPointerDown(event, beat.at)}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <span className="clip-axis-beat-dot" aria-hidden="true" />
            {isLoop ? (
              <span className="clip-axis-beat-loop-badge" aria-hidden="true">
                ↻
              </span>
            ) : null}
          </button>
        );
      })}
      {hint !== null ? <span className="clip-axis-beat-hint">{hint}</span> : null}
    </div>
  );
}