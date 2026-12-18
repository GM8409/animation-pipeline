// 主轴（全片片段序列）：按 `project.clips` 顺序把 clip 块排成一排，块间留接缝槽。
//
//   - 硬切：接缝槽里一条短竖线 `|`；
//   - 有入口转场（后一段的 `transitionIn`）：槽上放 `⋈` 标记 + 时长小字，悬停说明从哪进来；
//   - 点块 = 选中这一段（切当前片段，右栏看它的片段属性）；点块上的「进入」或双击块 = 进入片段内轴。
// 块宽按各自时长等比（时长 × pps）；没有任何有效时长时给占位宽。
import { useEffect, useRef, useState } from 'react';
import type { CoreTransition } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import { TRANSITION_LABEL } from './clip-transition.ts';

export interface ClipMeta {
  readonly duration: number;
  readonly transitionIn?: CoreTransition;
  readonly missing?: boolean;
}

export interface ClipMainAxisProps {
  readonly project: Project;
  readonly currentFile: string | null;
  readonly meta: Readonly<Record<string, ClipMeta>>;
  /** 切到某一段（留在主轴，右栏看它的片段属性）。 */
  readonly onPick: (file: string) => void;
  /** 进入某一段的片段内轴。 */
  readonly onEnter: (file: string) => void;
}

const SEAM_PX = 12;
const MIN_PPS = 14;
const MAX_PPS = 160;
const MIN_BLOCK_PX = 64;

export function ClipMainAxis({ project, currentFile, meta, onPick, onEnter }: ClipMainAxisProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [pps, setPps] = useState(60);

  useEffect(() => {
    const element = scrollRef.current;
    if (element === null) return;
    const measure = (): void => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const metas = project.clips.map((entry) => meta[entry.file]);
  const known = metas.every((item) => item !== undefined);
  const total = metas.reduce((sum, item) => sum + (item?.duration ?? 0), 0);

  useEffect(() => {
    if (!(width > 0) || project.clips.length === 0) return;
    const seams = Math.max(0, project.clips.length - 1) * SEAM_PX;
    const raw = total > 0 ? (width - 24 - seams) / total : MAX_PPS;
    setPps(Math.min(Math.max(raw, MIN_PPS), MAX_PPS));
  }, [width, total, project.clips.length]);

  return (
    <div className="clip-tl clip-axis" data-testid="clip-main-axis">
      <div className="clip-tl-bar">
        <strong className="clip-tl-title">主轴</strong>
        <span className="clip-tl-hint" title="全片片段序列；转场挂在后一段的入口（transitionIn）">
          {known ? `全片 ${project.clips.length} 段 · ${total.toFixed(2)}s · 点「进入」/ 双击块进片段轴 · 点 ⋈ 看转场` : '读取片段时长…'}
        </span>
        {currentFile === null ? null : (
          <button
            type="button"
            className="clip-tl-back"
            onClick={() => onEnter(currentFile)}
            title="进入当前片段的片段内轴"
          >
            进入当前片段 →
          </button>
        )}
        <span className="clip-tl-dur">{total.toFixed(2)}s</span>
      </div>
      <div className="clip-tl-scroll clip-axis-scroll" ref={scrollRef}>
        {project.clips.length === 0 ? (
          <div className="clip-tl-empty">还没有片段：左栏「片段」点「＋ 新建」开一段</div>
        ) : (
          <div className="clip-axis-strip">
            {project.clips.map((entry, index) => {
              const info = meta[entry.file];
              const duration = info?.duration ?? 0;
              const blockW = Math.max(duration > 0 ? duration * pps : MIN_BLOCK_PX, MIN_BLOCK_PX);
              const transition = info?.transitionIn;
              const active = entry.file === currentFile;
              const prev = index > 0 ? project.clips[index - 1] : undefined;
              return (
                <div className="clip-axis-item" key={entry.file}>
                  {index > 0 ? (
                    info === undefined ? (
                      <span className="clip-axis-seam" />
                    ) : transition === undefined ? (
                      <span className="clip-axis-seam" title="硬切">
                        <span className="clip-axis-cut" />
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="clip-axis-seam clip-axis-seam-trans"
                        title={`${prev?.clip ?? '上一段'} → ${entry.clip}：${TRANSITION_LABEL[transition.kind]} ${transition.dur}s（点它看属性）`}
                        onClick={() => onPick(entry.file)}
                      >
                        <span className="clip-axis-trans">⋈</span>
                        <span className="clip-axis-trans-dur">{transition.dur}s</span>
                      </button>
                    )
                  ) : null}
                  <div
                    className="clip-axis-block"
                    data-testid="clip-axis-block"
                    data-id={entry.clip}
                    data-current={active ? '1' : '0'}
                    style={{ width: blockW }}
                    onClick={() => onPick(entry.file)}
                    onDoubleClick={() => onEnter(entry.file)}
                  >
                    <span className="clip-axis-name">{entry.clip}</span>
                    <span className="clip-axis-dur">{info === undefined ? '…' : `${duration.toFixed(2)}s`}</span>
                    <button
                      type="button"
                      className="clip-axis-enter"
                      title="进入这一段的片段内轴"
                      onClick={(event) => {
                        event.stopPropagation();
                        onEnter(entry.file);
                      }}
                    >
                      进入
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}