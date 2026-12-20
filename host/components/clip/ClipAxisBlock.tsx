// 主轴上的单个 clip 块：上下窄文字条 + 中间首帧缩略图 + 块内进度填充/移动光线 + 本地时刻。
//
// 进度口径：`filmT` 是全片时刻，`start` 是该段在全片里的起点；块内只显示本段本地时刻。
// 未来段不画光条；正在播的段光线常亮并随 filmT 右移；播完的段左半填满、光线停在右缘变暗。
import type { CSSProperties } from 'react';
import type { ClipCore } from '../../../contract/schema/clip-core.ts';
import { ClipAxisThumb, CLIP_AXIS_THUMB_H } from './ClipAxisThumb.tsx';
import type { ClipAxisThumbContext } from './ClipAxisThumb.tsx';

export interface ClipAxisBlockProps {
  readonly clipId: string;
  readonly index: number;
  /** 当前选中的编辑片段（右栏正在看它）；不等于正在播放的段。 */
  readonly active: boolean;
  readonly start: number;
  readonly duration: number | null;
  readonly filmT: number;
  readonly playing: boolean;
  readonly width: number;
  /** 左侧接缝压着方形转场按钮时，文字左内边距加深让开交叠区（缩略图仍可被按钮压住）。 */
  readonly insetLeft: boolean;
  readonly clip: ClipCore | null;
  readonly thumb: ClipAxisThumbContext;
  readonly onPick: () => void;
  readonly onEnter: () => void;
}

const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;

export function ClipAxisBlock({
  clipId,
  index,
  active,
  start,
  duration,
  filmT,
  playing,
  width,
  insetLeft,
  clip,
  thumb,
  onPick,
  onEnter,
}: ClipAxisBlockProps) {
  const known = duration !== null && duration > 0;
  const localT = known ? Math.min(Math.max(filmT - start, 0), duration) : 0;
  const ratio = known ? localT / duration : 0;
  const started = known && filmT >= start - 1e-6;
  const running = started && filmT < start + duration - 1e-6;
  const done = started && !running;
  const lightLeft = ratio >= 1 ? 'calc(100% - 2px)' : `${round4(ratio * 100)}%`;
  const timeText = known ? `${localT.toFixed(2)}/${duration.toFixed(2)}s` : '…';
  const blockStyle: CSSProperties = { width };
  const lightStyle: CSSProperties = { left: lightLeft };
  const fillStyle: CSSProperties = { width: `${round4(ratio * 100)}%`, opacity: ratio > 0 ? 1 : 0 };
  return (
    <div
      className="clip-axis-block"
      data-testid="clip-axis-block"
      data-id={clipId}
      data-axis-index={index}
      data-current={active ? '1' : '0'}
      data-inset-left={insetLeft ? '1' : '0'}
      data-active={running ? '1' : done ? 'done' : '0'}
      data-playing={playing && running ? '1' : '0'}
      data-progress={ratio.toFixed(4)}
      data-has-thumb={clip === null ? '0' : '1'}
      style={blockStyle}
      title={`${clipId} · ${known ? `${localT.toFixed(2)} / ${duration.toFixed(2)}s` : '读取时长…'}`}
      onClick={onPick}
      onDoubleClick={onEnter}
    >
      <ClipAxisThumb clip={clip} {...thumb} width={width} height={CLIP_AXIS_THUMB_H} />
      <span className="clip-axis-fill" style={fillStyle} aria-hidden="true" />
      <span className="clip-axis-bar clip-axis-bar-top">
        <span className="clip-axis-name">{clipId}</span>
        <button
          type="button"
          className="clip-axis-enter"
          title="进入这一段的片段内轴"
          onClick={(event) => {
            event.stopPropagation();
            onEnter();
          }}
        >
          进入
        </button>
      </span>
      <span className="clip-axis-bar clip-axis-bar-bottom">
        <span className="clip-axis-dur" data-testid="clip-axis-time">
          {timeText}
        </span>
      </span>
      {started ? (
        <span className={`clip-axis-light${running ? ' on' : ''}`} style={lightStyle} aria-hidden="true" />
      ) : null}
    </div>
  );
}