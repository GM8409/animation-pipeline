// 主轴 clip 块的首帧缩略图：只读渲染该段在本地 t=0 的一帧（不叠加跨段转场）。
//
// 中间按输出画幅等比塞进块宽（两侧留白用该段背景色填满，白底幻灯片看起来就是白底），
// 和成片预览共用 filmFrameAt + drawClipLayer；纹理/程序化素材走与 ClipFilmStage 相同的解析器。
import { useMemo, useRef } from 'react';
import type { ClipCore } from '../../../contract/schema/clip-core.ts';
import type { Project } from '../../../contract/schema/project.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Material, Raster } from '../../../contract/types.ts';
import { filmFrameAt } from '../../../runtime/film.ts';
import { CanvasHost } from '../canvas/CanvasHost.tsx';
import type { TextureResolver } from '../canvas/raster2d.ts';
import { fitOf } from '../../clip/clip-scale.ts';
import { paintFilmFrame } from './film-paint.ts';

/** 主轴块与上下文字条的高度（CSS 与画布尺寸共用同一组常量）。 */
export const CLIP_AXIS_BLOCK_H = 128;
export const CLIP_AXIS_BAR_H = 24;
export const CLIP_AXIS_THUMB_H = CLIP_AXIS_BLOCK_H - CLIP_AXIS_BAR_H * 2;

export interface ClipAxisThumbContext {
  readonly project: Project;
  readonly prototypes: readonly Prototype[];
  readonly materials: ReadonlyMap<string, Material>;
  readonly materialErrors: ReadonlyMap<string, string>;
  readonly resolveTexture?: TextureResolver;
  readonly textureVersion: number;
}

export interface ClipAxisThumbProps extends ClipAxisThumbContext {
  readonly clip: ClipCore | null;
  readonly width: number;
  readonly height: number;
}

const EMPTY_FALLBACK = '#151920';

export function ClipAxisThumb({
  clip,
  width,
  height,
  project,
  prototypes,
  materials,
  materialErrors,
  resolveTexture,
  textureVersion,
}: ClipAxisThumbProps) {
  const frame = useMemo(() => (clip === null ? null : filmFrameAt([clip], 0, project)), [clip, project]);
  const byKind = useMemo(() => new Map(prototypes.map((proto) => [proto.kind, proto] as const)), [prototypes]);
  const view = useMemo(
    () => fitOf(width, height, project.output.w, project.output.h, 0),
    [width, height, project.output.w, project.output.h],
  );
  const background = frame?.background ?? project.background ?? EMPTY_FALLBACK;

  // 只在内容真的变了时推进 paintToken，播放中每帧重渲染不会重画缩略图。
  const tokenRef = useRef(0);
  const depsRef = useRef<readonly unknown[] | null>(null);
  const deps = [clip, project.output.w, project.output.h, project.background, prototypes, materials, materialErrors, textureVersion, width, height];
  if (depsRef.current === null || deps.some((value, index) => !Object.is(value, depsRef.current?.[index]))) {
    depsRef.current = deps;
    tokenRef.current += 1;
  }

  const paint = (raster: Raster): void => {
    raster.rect(0, 0, width, height, background);
    if (frame === null) return;
    paintFilmFrame(
      raster,
      { project, prototypes: byKind, materials, materialErrors },
      frame,
      { view, surfaceW: width, surfaceH: height },
    );
  };

  return (
    <div className="clip-axis-thumb" data-testid="clip-axis-thumb" data-has-clip={frame === null ? '0' : '1'} style={{ background }}>
      {frame !== null && width > 0 && height > 0 ? (
        <CanvasHost width={width} height={height} paint={paint} paintToken={tokenRef.current} resolveTexture={resolveTexture} />
      ) : null}
    </div>
  );
}