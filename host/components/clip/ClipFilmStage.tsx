// 成片预览画布（主轴播放用）：只读，把 `filmFrameAt` 算出的一帧层列表按输出画幅画出来。
// 不接管编辑交互（选择 / 拖拽 / 关键帧都在片段内轴的 ClipStage 里）；绘制与 ClipStage 共用 clip-draw。
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from '../../../contract/schema/project.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Material, Raster } from '../../../contract/types.ts';
import type { FilmFrame } from '../../../runtime/film.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import { CanvasHost } from '../canvas/CanvasHost.tsx';
import { useProtoTextures } from '../../clip/hooks/useProtoTextures.ts';
import { fitOf } from '../../clip/clip-scale.ts';
import { paintFilmFrame } from './film-paint.ts';

export interface ClipFilmStageProps {
  readonly project: Project;
  readonly prototypes: readonly Prototype[];
  readonly target: WriterTarget | null;
  readonly materials?: ReadonlyMap<string, Material>;
  readonly materialErrors?: ReadonlyMap<string, string>;
  readonly frame: FilmFrame;
}

const EMPTY_MATERIALS: ReadonlyMap<string, Material> = new Map();
const EMPTY_MATERIAL_ERRORS: ReadonlyMap<string, string> = new Map();
const TRANSITION_TAG: Record<NonNullable<FilmFrame['transition']>['kind'], string> = {
  crossfade: '交叉叠化',
  dip: '压暗',
  morph: '平滑',
  reveal: '圆形揭示',
};

export function ClipFilmStage({
  project,
  prototypes,
  target,
  materials = EMPTY_MATERIALS,
  materialErrors = EMPTY_MATERIAL_ERRORS,
  frame,
}: ClipFilmStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const element = hostRef.current;
    if (element === null) return;
    const measure = (): void => setSize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const byKind = useMemo(() => new Map(prototypes.map((proto) => [proto.kind, proto] as const)), [prototypes]);
  const textures = useProtoTextures(prototypes, target);
  const view = useMemo(() => fitOf(size.w, size.h, project.output.w, project.output.h), [size.w, size.h, project.output.w, project.output.h]);
  const tickRef = useRef(0);
  tickRef.current += 1;

  const paint = (raster: Raster): void => {
    paintFilmFrame(
      raster,
      { project, prototypes: byKind, materials, materialErrors },
      frame,
      {
        view,
        surfaceW: size.w,
        surfaceH: size.h,
        backdrop: '#0b0e14',
        frameOutline: 'rgba(96,116,140,0.85)',
      },
    );
  };

  const transition = frame.transition;
  return (
    <div className="clip-stage clip-film-stage" data-testid="clip-film-stage" data-clip={frame.clipId} ref={hostRef}>
      {size.w > 0 && size.h > 0 ? (
        <CanvasHost width={size.w} height={size.h} paint={paint} paintToken={tickRef.current} resolveTexture={textures.resolve} />
      ) : null}
      <div className="clip-stage-badge">
        <span>
          {project.output.w}×{project.output.h}
        </span>
        <span className="clip-stage-time">
          {frame.clipId} · {frame.localT.toFixed(2)}/{frame.clip.duration.toFixed(2)}s
        </span>
        <span>{frame.layers.filter((layer) => layer.state.alpha > 0).length} 层</span>
        {transition === null ? null : (
          <span className="film-trans" data-testid="film-transition-badge" data-kind={transition.kind}>
            {TRANSITION_TAG[transition.kind]}转场 {Math.round(transition.eased * 100)}%
          </span>
        )}
      </div>
    </div>
  );
}